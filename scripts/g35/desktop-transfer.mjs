import { generateKeyPairSync } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { dpapi } from "../g0/private.mjs";
import { stageTransfer } from "./staging.mjs";
import { authenticatedTransferFetch } from "./download.mjs";
import { transferLifecycle } from "./transfer-lifecycle.mjs";

// This entrypoint receives only a random job ID. Session/keys never use argv or
// public events; the desktop core seals the selected account's configuration.
for (const name of ["log", "warn", "error", "info", "debug"])
  console[name] = () => {};
const run = process.argv[2];
if (!/^[a-f0-9-]{36}$/.test(run ?? "")) process.exit(2);
const root = resolve(".g35/runs", run);
const emit = (phase, bytes = 0) =>
  process.stdout.write(JSON.stringify({ phase, bytes }) + "\n");
const abort = new AbortController();
async function identities(api, ownId) {
  const users = [],
    groups = [];
  for (let page = 1; page <= 10; page++) {
    const friends = await api.getAllFriends(200, page);
    for (const u of friends)
      users.push({
        id: String(u.userId),
        globalId: String(u.globalId ?? ""),
        title: u.displayName || u.zaloName || "",
      });
    if (friends.length < 200) break;
  }
  const ids = Object.keys((await api.getAllGroups()).gridVerMap).slice(0, 2000);
  for (let i = 0; i < ids.length; i += 20) {
    const info = await api.getGroupInfo(ids.slice(i, i + 20));
    for (const [id, g] of Object.entries(info.gridInfoMap))
      groups.push({
        id,
        globalId: String(g.globalId ?? ""),
        title: g.name || "",
      });
  }
  return { version: 1, ownId, users, groups };
}
let api, timer, lifecycle;
try {
  const config = JSON.parse(
    await dpapi(
      "unprotect",
      await readFile(resolve(root, "desktop-session.dpapi"), "utf8"),
    ),
  );
  const { Zalo } = await import("../../.g35/upstream/runtime/index.js");
  emit("authenticating");
  api = await new Zalo({
    logging: false,
    checkUpdate: false,
    selfListen: true,
  }).login(config.session);
  if (String(api.getOwnId()) !== config.ownId) throw Error("ACCOUNT_MISMATCH");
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
        ownId: config.ownId,
        publicKey,
        privateKey: keys.privateKey,
      }),
    ),
    { flag: "wx", mode: 0o600 },
  );
  await new Promise((accept, reject) => {
    let announced = false,
      settled = false;
    const fail = () => {
      if (!settled) {
        settled = true;
        abort.abort();
        reject(Error("TRANSFER_FAILED"));
      }
    };
    lifecycle = transferLifecycle(fail, () => {});
    timer = setTimeout(fail, 5 * 60 * 1000);
    api.listener.on("error", fail);
    api.listener.on("closed", () => {
      if (!announced) fail();
    });
    api.listener.on("sync_event", (event) => {
      if (settled || event.data?.public_key !== publicKey) return;
      if (event.type === "transfer_error") {
        lifecycle.phoneError(event.data.error_code);
        return;
      }
      if (event.type !== "syncmsg_info" || announced) return;
      announced = true;
      lifecycle.announce();
      emit("downloading");
      void (async () => {
        await writeFile(
          resolve(root, "announcement.dpapi"),
          await dpapi("protect", JSON.stringify(event.data)),
          { flag: "wx", mode: 0o600 },
        );
        const result = await stageTransfer(
          event.data,
          publicKey,
          (value) => dpapi("protect", value),
          abort.signal,
          authenticatedTransferFetch(api.getContext(), publicKey, event.data),
          resolve(root, "staging"),
        );
        try {
          await writeFile(
            resolve(root, "identity-reference.dpapi"),
            await dpapi(
              "protect",
              JSON.stringify(await identities(api, config.ownId)),
            ),
            { flag: "wx", mode: 0o600 },
          );
        } catch {
          /* Missing optional metadata cannot justify guessing identities. */
        }
        if (settled) return;
        settled = true;
        emit("staged", result.bytes);
        accept();
      })().catch(fail);
    });
    api.listener.once("cipher_key", () => {
      emit("waiting_phone");
      void api.pullMobile({ public_key: publicKey }).catch(fail);
    });
    api.listener.start({ retryOnClose: false });
  });
} catch {
  emit("failed");
  process.exitCode = 1;
} finally {
  clearTimeout(timer);
  lifecycle?.close();
  abort.abort();
  api?.listener.stop();
}
