import { generateKeyPairSync, randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { dpapi, loadSession, saveSession } from "../g0/private.mjs";
import { FaultAgent } from "../g0/network.mjs";
import { createQRViewer, openBrowser } from "../g0/qr.mjs";
import { stageTransfer } from "./staging.mjs";
import { authenticatedTransferFetch } from "./download.mjs";
import { transferLifecycle } from "./transfer-lifecycle.mjs";

// Provider errors can include credentials. Only fixed diagnostic codes reach stdout.
for (const name of ["log", "warn", "error", "info", "debug"])
  console[name] = () => {};
const report = {
  version: 1,
  revision: "29d01c4732391cf1b68a6630cd715199ef46348a",
  events: [],
  downloaded: false,
  read: false,
  mapped: false,
  imported: false,
};
function event(code, extra = {}) {
  report.events.push({ at: new Date().toISOString(), code, ...extra });
  process.stdout.write(JSON.stringify({ code, ...extra }) + "\n");
}
const abort = new AbortController();
const runDir = resolve(".g35/runs", randomUUID());
let api,
  viewer,
  timer,
  cancelLogin,
  finishing = false,
  transferring = false;
const lifecycle = transferLifecycle(
  () => void finish("phone_transfer_error"),
  (code) => event("phone_error_code", { code }),
);
async function finish(code) {
  if (finishing) return;
  finishing = true;
  lifecycle.close();
  clearTimeout(timer);
  abort.abort();
  cancelLogin?.();
  api?.listener.stop();
  viewer?.close();
  event(code);
  if (!["cancelled", "awaiting_format_research"].includes(code))
    process.exitCode = 1;
  await mkdir(resolve(".g35"), { recursive: true });
  await writeFile(
    resolve(".g35/last-evidence.json"),
    JSON.stringify(report, null, 2),
  );
  await mkdir(runDir, { recursive: true });
  await writeFile(
    resolve(runDir, "evidence.json"),
    JSON.stringify(report, null, 2),
  );
}
process.once("SIGINT", () => void finish("cancelled"));
try {
  const { Zalo, LoginQRCallbackEventType } =
    await import("../../.g35/upstream/runtime/index.js");
  const network = new FaultAgent();
  const zalo = new Zalo({
    logging: false,
    checkUpdate: false,
    selfListen: true,
    agent: network,
    polyfill: network.fetch.bind(network),
  });
  viewer = await createQRViewer();
  const cached = await loadSession("zalo");
  if (cached) api = await zalo.login(cached);
  else {
    event("qr_required");
    openBrowser(viewer.url);
    api = await zalo.loginQR(undefined, (e) => {
      if (e.actions?.abort) cancelLogin = e.actions.abort;
      if (finishing) {
        e.actions?.abort?.();
        return;
      }
      if (e.type === LoginQRCallbackEventType.QRCodeGenerated)
        viewer.update(e.data.image, "ready");
      if (e.type === LoginQRCallbackEventType.QRCodeScanned)
        viewer.update(null, "scanned");
      if (
        [
          LoginQRCallbackEventType.QRCodeExpired,
          LoginQRCallbackEventType.QRCodeDeclined,
        ].includes(e.type)
      )
        e.actions.abort();
    });
  }
  cancelLogin = null;
  if (finishing) throw new Error("CANCELLED");
  const ctx = api.getContext();
  await saveSession("zalo", {
    cookie: ctx.cookie.toJSON().cookies,
    imei: ctx.imei,
    userAgent: ctx.userAgent,
  });
  viewer.close();
  viewer = null;
  event("authenticated");
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 2048,
    publicKeyEncoding: { type: "spki", format: "der" },
    privateKeyEncoding: { type: "pkcs8", format: "pem" },
  });
  const publicKeyBase64 = publicKey.toString("base64");
  await mkdir(runDir, { recursive: true });
  await writeFile(
    resolve(runDir, "transfer-key.dpapi"),
    await dpapi(
      "protect",
      JSON.stringify({
        publicKey: publicKeyBase64,
        privateKey,
        ownId: api.getOwnId(),
      }),
    ),
    { mode: 0o600 },
  );
  api.listener.on("error", () => void finish("listener_error"));
  api.listener.on("closed", () => void finish("listener_closed"));
  api.listener.on("sync_event", (e) => {
    if (finishing || e.data?.public_key !== publicKeyBase64) return;
    if (e.type === "user_confirm") {
      // The upstream does not document user_action values: retain only the numeric code.
      event("phone_action", {
        action: Number.isSafeInteger(e.data.user_action)
          ? e.data.user_action
          : -1,
      });
    } else if (e.type === "transfer_error") {
      lifecycle.phoneError(
        Number.isSafeInteger(e.data.error_code) ? e.data.error_code : -1,
      );
    } else if (e.type === "syncmsg_info" && !transferring) {
      if (!lifecycle.announce()) return;
      transferring = true;
      event("transfer_announced");
      void dpapi("protect", JSON.stringify(e.data))
        .then((value) =>
          writeFile(resolve(runDir, "announcement.dpapi"), value, {
            mode: 0o600,
          }),
        )
        .then(() =>
          stageTransfer(
            e.data,
            publicKeyBase64,
            (value) => dpapi("protect", value),
            abort.signal,
            authenticatedTransferFetch(
              api.getContext(),
              publicKeyBase64,
              e.data,
            ),
            resolve(runDir, "staging"),
          ),
        )
        .then(async (result) => {
          report.downloaded = true;
          event("staged", result);
          await finish("awaiting_format_research");
        })
        .catch((error) => {
          if (finishing) return;
          const code = /^[A-Z_]{3,60}$/.test(error.message)
            ? error.message
            : "TRANSFER_FAILED";
          event("transfer_failed", { reason: code });
          return finish("transfer_validation_or_download_failed");
        });
    }
  });
  timer = setTimeout(() => void finish("expired"), 5 * 60 * 1000);
  api.listener.once("cipher_key", () => {
    if (!finishing)
      void api
        .pullMobile({ public_key: publicKeyBase64 })
        .then(() => event("request_accepted_waiting_phone"))
        .catch(() => finish("request_failed"));
  });
  api.listener.start({ retryOnClose: false });
} catch (error) {
  if (!finishing) {
    const code = [
      "Cannot get API login version",
      "Unable to generate QRCode",
      "Cannot get scan result",
      "Cannot get confirm result",
      "Cannot get session",
      "Can't get account info",
      "Can't login",
    ].find((value) => String(error.message).startsWith(value));
    if (code) event("login_step_failed", { step: code });
    else
      event("setup_error_type", {
        type: ["TypeError", "ZaloApiError", "ZaloApiLoginQRAborted"].includes(
          error.name,
        )
          ? error.name
          : "other",
      });
    await finish("authentication_or_setup_failed");
    process.exitCode = 1;
  }
}
