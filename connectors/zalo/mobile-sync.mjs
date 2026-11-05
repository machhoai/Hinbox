import { generateKeyPairSync, randomUUID } from "node:crypto";
import { writeFile, rename } from "node:fs/promises";
import { resolve } from "node:path";
import { dpapi } from "../../scripts/g0/private.mjs";
import { stageTransferWithRetry } from "../../scripts/g35/staging.mjs";
import { authenticatedTransferFetch } from "../../scripts/g35/download.mjs";
import { transferLifecycle } from "../../scripts/g35/transfer-lifecycle.mjs";
import { mobileRunDirectory } from "./paths.mjs";

// Observe only mobile-sync controls on the socket already owned by the inbox.
// Do not log in, replace onmessage, or start/stop a second listener.
export function observeMobileSync(
  api,
  receive,
  decode,
  onDisconnect = () => {},
) {
  const socket = api.listener.ws;
  if (!socket || !api.listener.cipherKey) throw Error("NOT_CONNECTED");
  let closed = false;
  const message = async (raw) => {
    if (
      closed ||
      !Buffer.isBuffer(raw) ||
      raw.length < 4 ||
      raw.length > 8 * 1024 * 1024
    )
      return;
    if (raw[0] !== 1 || raw.readUInt16LE(1) !== 601 || raw[3] !== 0) return;
    try {
      const frame = JSON.parse(raw.subarray(4).toString("utf8"));
      const data = (await decode(frame, api.listener.cipherKey)).data;
      if (closed) return;
      for (const control of data.controls ?? []) {
        if (control.content?.act_type !== "syncmsgmb") continue;
        const content = control.content;
        const value =
          typeof content.data === "string"
            ? JSON.parse(content.data)
            : content.data;
        receive({ type: content.act, data: value });
      }
    } catch {
      /* Malformed/unrelated controls must not break live messages. */
    }
  };
  socket.on("message", message);
  socket.on("close", onDisconnect);
  return () => {
    closed = true;
    socket.off("message", message);
    socket.off("close", onDisconnect);
  };
}

export async function waitForMobileSocket(api, signal, timeoutMs = 30000) {
  signal.throwIfAborted();
  if (api?.listener?.ws && api.listener.cipherKey) return;
  await new Promise((accept, reject) => {
    let timer, interval;
    const cleanup = () => {
      clearTimeout(timer);
      clearInterval(interval);
      signal.removeEventListener("abort", abort);
      api.listener.off("cipher_key", check);
    };
    const abort = () => {
      cleanup();
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
    };
    const check = () => {
      if (api.listener.ws && api.listener.cipherKey) {
        cleanup();
        accept();
      }
    };
    signal.addEventListener("abort", abort, { once: true });
    api.listener.on("cipher_key", check);
    interval = setInterval(check, 100);
    timer = setTimeout(() => {
      cleanup();
      reject(Error("NOT_CONNECTED"));
    }, timeoutMs);
    if (signal.aborted) abort();
    else check();
  });
}

export async function mobileProgress(run, phase, bytes = 0) {
  if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(run ?? ""))
    throw Error("INVALID_JOB");
  const path = resolve(mobileRunDirectory(run), "progress.json");
  const temp = `${path}.${randomUUID()}.tmp`;
  await writeFile(temp, JSON.stringify({ phase, bytes }), {
    flag: "wx",
    mode: 0o600,
  });
  await rename(temp, path);
}

export async function mobileFailure(run, error, stage) {
  // Persist allowlisted diagnostics only: never provider text, URL or keys.
  const codes = [
    "TRANSFER_DOWNLOAD_FAILED",
    "TRANSFER_SIZE_EXCEEDED",
    "TRANSFER_SIZE_MISMATCH",
    "TRANSFER_CHECKSUM_MISMATCH",
    "INVALID_TRANSFER_SIZE",
    "UNTRUSTED_TRANSFER_URL",
    "UNSUPPORTED_TRANSFER_CHECKSUM",
    "UNRELATED_TRANSFER",
    "NOT_CONNECTED",
    "MOBILE_SYNC_TIMEOUT",
    "MOBILE_SYNC_FAILED",
  ];
  const code = codes.includes(error?.message)
    ? error.message
    : stage === "download"
      ? "TRANSFER_DOWNLOAD_FAILED"
      : "MOBILE_SYNC_FAILED";
  const path = resolve(mobileRunDirectory(run), "failure.json");
  if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(run ?? ""))
    throw Error("INVALID_JOB");
  await writeFile(
    path,
    JSON.stringify({
      code,
      stage,
      status: Number.isInteger(error?.status) ? error.status : null,
    }),
    { mode: 0o600, flag: "wx" },
  ).catch((error) => {
    if (error.code !== "EEXIST") throw error;
  });
  await mobileProgress(run, "failed");
}

export async function syncOnConnection(api, run, signal) {
  if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(run ?? ""))
    throw Error("INVALID_JOB");
  const root = mobileRunDirectory(run);
  await waitForMobileSocket(api, signal);
  const { decodeEventData } = await import(
    new URL("./utils.js", import.meta.resolve("zca-js"))
  );
  const { pullMobileFactory } =
    await import("../../.g35/upstream/runtime/apis/pullMobile.js");
  const pull = pullMobileFactory(api.getContext(), api);
  const keys = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "der" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  const publicKey = keys.publicKey.toString("base64");
  await writeFile(
    resolve(root, "transfer-key.dpapi"),
    await dpapi(
      "protect",
      JSON.stringify({
        ownId: String(api.getOwnId()),
        publicKey,
        privateKey: keys.privateKey,
      }),
    ),
    { flag: "wx", mode: 0o600 },
  );
  const abort = new AbortController();
  const onAbort = () => abort.abort();
  signal.addEventListener("abort", onAbort, { once: true });
  if (signal.aborted) abort.abort();
  let detach, timer, lifecycle;
  let failureStage = "preparing";
  try {
    await new Promise((accept, reject) => {
      let announced = false,
        settled = false;
      const fail = (error = new Error("MOBILE_SYNC_FAILED")) => {
        if (!settled) {
          settled = true;
          abort.abort();
          reject(
            error instanceof Error ? error : new Error("MOBILE_SYNC_FAILED"),
          );
        }
      };
      abort.signal.addEventListener("abort", fail, { once: true });
      if (abort.signal.aborted) return fail();
      lifecycle = transferLifecycle(fail, () => {});
      timer = setTimeout(
        () => fail(new Error("MOBILE_SYNC_TIMEOUT")),
        5 * 60 * 1000,
      );
      detach = observeMobileSync(
        api,
        (event) => {
          if (settled || event.data?.public_key !== publicKey) return;
          if (event.type === "transfer_error") {
            lifecycle.phoneError(event.data.error_code);
            return;
          }
          if (event.type !== "syncmsg_info" || announced) return;
          announced = true;
          failureStage = "download";
          lifecycle.announce();
          void (async () => {
            await mobileProgress(run, "downloading");
            await writeFile(
              resolve(root, "announcement.dpapi"),
              await dpapi("protect", JSON.stringify(event.data)),
              { flag: "wx", mode: 0o600 },
            );
            const result = await stageTransferWithRetry(
              event.data,
              publicKey,
              (value) => dpapi("protect", value),
              abort.signal,
              authenticatedTransferFetch(
                api.getContext(),
                publicKey,
                event.data,
              ),
              resolve(root, "staging"),
            );
            failureStage = "staging";
            if (settled) return;
            await mobileProgress(run, "staged", result.bytes);
            if (settled || abort.signal.aborted) return;
            settled = true;
            accept();
          })().catch(fail);
        },
        decodeEventData,
        () => {
          if (!announced) fail(new Error("NOT_CONNECTED"));
        },
      );
      void mobileProgress(run, "requesting_phone")
        .then(async () => {
          await pull({ public_key: publicKey });
          failureStage = "waiting_phone";
          if (!announced && !settled && !abort.signal.aborted)
            await mobileProgress(run, "waiting_phone");
        })
        .catch(fail);
    });
  } catch (error) {
    await mobileFailure(run, error, failureStage).catch(() => {});
    throw error;
  } finally {
    clearTimeout(timer);
    lifecycle?.close();
    detach?.();
    signal.removeEventListener("abort", onAbort);
    abort.abort();
  }
}
