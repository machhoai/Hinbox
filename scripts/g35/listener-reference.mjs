import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Zalo } from "zca-js";
import { loadSession, dpapi } from "../g0/private.mjs";
import { bootstrapHistory } from "../../connectors/zalo/history.mjs";
for (const name of ["log", "warn", "error", "info", "debug"])
  console[name] = () => {};
const run = process.argv[2];
if (!/^[a-f\d-]{36}$/.test(run ?? "")) throw new Error("RUN_ID_REQUIRED");
const root = resolve(".g35/runs", run);
let api,
  cleanup,
  timer,
  finished = false;
const records = new Map();
async function finish(code) {
  if (finished) return;
  finished = true;
  clearTimeout(timer);
  cleanup?.();
  api?.listener.stop();
  const prior = JSON.parse(
    await dpapi(
      "unprotect",
      await readFile(resolve(root, "server-reference.dpapi"), "utf8"),
    ),
  );
  const reference = {
    version: 1,
    ownId: api.getOwnId(),
    messages: [...prior.messages, ...records.values()],
    labels: prior.labels,
  };
  await writeFile(
    resolve(root, "server-reference.dpapi"),
    await dpapi("protect", JSON.stringify(reference)),
    { mode: 0o600 },
  );
  const evidence = {
    code,
    reference_messages: records.size,
    sent_messages: 0,
    mark_read: false,
  };
  await writeFile(
    resolve(root, "listener-reference-evidence.json"),
    JSON.stringify(evidence, null, 2),
  );
  process.stdout.write(JSON.stringify(evidence) + "\n");
}
try {
  const prior = JSON.parse(
    await dpapi(
      "unprotect",
      await readFile(resolve(root, "server-reference.dpapi"), "utf8"),
    ),
  );
  api = await new Zalo({
    logging: false,
    checkUpdate: false,
    selfListen: true,
  }).login(await loadSession("zalo"));
  if (api.getOwnId() !== prior.ownId) throw new Error("ACCOUNT_MISMATCH");
  const receive = (messages) => {
    if (finished) return;
    for (const m of messages) {
      if (records.size >= 5000) break;
      const d = m.data;
      const row = {
        sourceId: String(d.msgId),
        cliMsgId: String(d.cliMsgId),
        sourceTime: Number(d.ts),
        threadId: String(m.threadId),
        kind: m.type === 1 ? "group" : "user",
        sender: String(d.uidFrom),
        selfSent: !!m.isSelf || String(d.uidFrom) === api.getOwnId(),
        content: d.content,
        msgType: d.msgType,
        quote: d.quote ?? null,
      };
      if (row.kind === "user" && row.selfSent) row.threadId = String(d.idTo);
      records.set(`${row.kind}:${row.threadId}:${row.sourceId}`, row);
    }
  };
  api.listener.on("old_messages", receive);
  api.listener.on("message", (m) => receive([m]));
  api.listener.on("error", () => void finish("listener_error"));
  api.listener.on("closed", () => void finish("listener_closed"));
  cleanup = bootstrapHistory(
    api.listener,
    (state) => {
      if (["ready", "empty"].includes(state)) void finish(state);
    },
    { maxPages: 5, timeoutMs: 15000 },
  );
  timer = setTimeout(() => void finish("bounded_timeout"), 45000);
  api.listener.start({ retryOnClose: false });
} catch {
  process.stdout.write('{"code":"reference_failed"}\n');
  process.exitCode = 1;
}
