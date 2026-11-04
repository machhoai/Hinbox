import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Zalo } from "zca-js";
import { loadSession, dpapi } from "../g0/private.mjs";
for (const name of ["log", "warn", "error", "info", "debug"])
  console[name] = () => {};
const run = process.argv[2];
if (!/^[a-f\d-]{36}$/.test(run ?? "")) throw Error("RUN_ID_REQUIRED");
const root = resolve(".g35/runs", run);
try {
  const reference = JSON.parse(
    await dpapi(
      "unprotect",
      await readFile(resolve(root, "app-reference.dpapi"), "utf8"),
    ),
  );
  const api = await new Zalo({ logging: false, checkUpdate: false }).login(
    await loadSession("zalo"),
  );
  if (api.getOwnId() !== reference.ownId) throw Error("ACCOUNT_MISMATCH");
  const users = [];
  const own = await api.getUserInfo(reference.ownId);
  for (const [id, u] of Object.entries(own.changed_profiles))
    users.push({
      id,
      globalId: String(u.globalId ?? ""),
      key: String(u.key ?? ""),
      userKey: String(u.userKey ?? ""),
      title: u.displayName || u.zaloName || "",
    });
  for (let page = 1; page <= 10; page++) {
    const friends = await api.getAllFriends(200, page);
    users.push(
      ...friends.map((u) => ({
        id: String(u.userId),
        globalId: String(u.globalId ?? ""),
        key: String(u.key ?? ""),
        userKey: String(u.userKey ?? ""),
        title: u.displayName || u.zaloName || "",
      })),
    );
    if (friends.length < 200) break;
  }
  const groupIds = Object.keys((await api.getAllGroups()).gridVerMap);
  const groups = [];
  for (let i = 0; i < groupIds.length; i += 20) {
    const info = await api.getGroupInfo(groupIds.slice(i, i + 20));
    for (const [id, g] of Object.entries(info.gridInfoMap))
      groups.push({
        id,
        globalId: String(g.globalId ?? ""),
        title: g.name || "",
      });
  }
  await writeFile(
    resolve(root, "identity-reference.dpapi"),
    await dpapi(
      "protect",
      JSON.stringify({ version: 1, ownId: reference.ownId, users, groups }),
    ),
    { mode: 0o600 },
  );
  process.stdout.write(
    JSON.stringify({
      users: users.length,
      groups: groups.length,
      sent_messages: 0,
    }) + "\n",
  );
} catch {
  process.stdout.write('{"code":"identity_reference_failed"}\n');
  process.exitCode = 1;
}
