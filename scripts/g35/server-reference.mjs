import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { dpapi, loadSession } from "../g0/private.mjs";
import { Zalo } from "zca-js";

for (const name of ["log", "warn", "error", "info", "debug"])
  console[name] = () => {};
const run = process.argv[2];
if (!/^[a-f\d-]{36}$/.test(run ?? "")) throw new Error("RUN_ID_REQUIRED");
const root = resolve(".g35/runs", run);
let stage = "load";
try {
  const reference = JSON.parse(
    await dpapi(
      "unprotect",
      await readFile(resolve(root, "app-reference.dpapi"), "utf8"),
    ),
  );
  const shortReference = process.argv.includes("--short-groups")
    ? JSON.parse(
        await dpapi(
          "unprotect",
          await readFile(resolve(root, "short-group-reference.dpapi"), "utf8"),
        ),
      )
    : null;
  if (shortReference && shortReference.ownId !== reference.ownId)
    throw Error("ACCOUNT_MISMATCH");
  stage = "login";
  const native = process.argv.includes("--probe-session")
    ? { version: 1, payload: await loadSession("zalo") }
    : JSON.parse(
        await dpapi(
          "unprotect",
          (
            await readFile(
              resolve(
                process.env.LOCALAPPDATA,
                "dev.unifiedinbox.desktop/sessions/zalo-primary.dpapi",
              ),
            )
          ).toString("base64"),
        ),
      );
  if (native.version !== 1) throw new Error("SESSION_VERSION_MISMATCH");
  const api = await new Zalo({
    logging: false,
    checkUpdate: false,
    selfListen: true,
  }).login(native.payload);
  if (api.getOwnId() !== reference.ownId) throw new Error("ACCOUNT_MISMATCH");
  stage = "module";
  const { apiFactory } = await import(
    new URL("./utils.js", import.meta.resolve("zca-js"))
  );
  // PR #370 pinned in RESEARCH.md: one read-only page, never paginate with Number IDs.
  const history = apiFactory()((provider, ctx, utils) => async (groupId) => {
    const params = {
      groupId,
      globalMsgId: 0,
      count: 50,
      msgIds: [],
      imei: ctx.imei,
      src: 3,
    };
    const url = utils.makeURL(
      `${provider.zpwServiceMap.group_cloud_message[0]}/api/cm/getrecentv2`,
      { params: utils.encodeAES(JSON.stringify(params)), nretry: 0 },
    );
    return utils.resolve(
      await utils.request(url, { method: "GET" }),
      (result) =>
        typeof result.data === "string" ? JSON.parse(result.data) : result.data,
    );
  })(api.getContext(), api);
  const groups = [
    ...new Set(
      reference.messages
        .filter((m) => m.kind === "group")
        .map((m) => m.threadId),
    ),
  ].slice(0, 10);
  const allGroups = Object.keys((await api.getAllGroups()).gridVerMap);
  process.stdout.write(
    JSON.stringify({
      code: "group_inventory",
      total: allGroups.length,
      matched: groups.filter((id) => allGroups.includes(id)).length,
      prefixed: groups.filter((id) => id.startsWith("g")).length,
    }) + "\n",
  );
  const messages = [],
    failures = [];
  stage = "groups";
  for (const id of groups) {
    try {
      let result = await history(
        shortReference?.groups.find((g) => g.id === id)?.shortId ??
          (id.startsWith("g") ? id.slice(1) : id),
      );
      process.stdout.write(
        JSON.stringify({
          code: "history_result",
          error: result?.error ?? null,
          messages: result?.groupMsgs?.length ?? 0,
        }) + "\n",
      );
      if (!result.groupMsgs?.length) {
        const legacy = await api.getGroupChatHistory(id, 50);
        result = {
          groupMsgs: (legacy.groupMsgs ?? []).map((m) => m.data ?? m),
        };
      }
      for (const d of result.groupMsgs ?? [])
        messages.push({
          sourceId: String(d.msgId),
          cliMsgId: String(d.cliMsgId),
          sourceTime: Number(d.ts),
          kind: "group",
          threadId: id,
          sender:
            String(d.uidFrom) === "0" ? reference.ownId : String(d.uidFrom),
          selfSent:
            String(d.uidFrom) === "0" || String(d.uidFrom) === reference.ownId,
          content: d.content,
          msgType: d.msgType,
          quote: d.quote ?? null,
        });
    } catch {
      failures.push("group_history_failed");
    }
  }
  // Keep display names as labels only, never use them as identity evidence.
  const labels = [];
  stage = "friends";
  for (let page = 1; page <= 10; page++) {
    const friends = await api.getAllFriends(200, page);
    labels.push(
      ...friends.map((f) => ({
        id: String(f.userId),
        title: f.displayName || f.zaloName || "",
      })),
    );
    if (friends.length < 200) break;
  }
  stage = "save";
  await writeFile(
    resolve(root, "server-reference.dpapi"),
    await dpapi(
      "protect",
      JSON.stringify({ version: 1, ownId: reference.ownId, messages, labels }),
    ),
    { mode: 0o600 },
  );
  const evidence = {
    groups_requested: groups.length,
    messages: messages.length,
    failures: failures.length,
    labels: labels.length,
    listener_started: false,
    sent_messages: 0,
  };
  await writeFile(
    resolve(root, "server-reference-evidence.json"),
    JSON.stringify(evidence, null, 2),
  );
  process.stdout.write(JSON.stringify(evidence) + "\n");
} catch (error) {
  const known = [
    "Đăng nhập thất bại",
    "Khởi tạo ngữ cảnh thất bại.",
    "Missing signkey",
    "Cookie is not available",
  ].find((message) => error.message === message);
  process.stdout.write(
    JSON.stringify({
      stage,
      code:
        known ??
        (/^[A-Z_]{3,60}$/.test(error.message)
          ? error.message
          : "REFERENCE_FAILED"),
      type: error.name === "TypeError" ? "TypeError" : "other",
    }) + "\n",
  );
  process.exitCode = 1;
}
