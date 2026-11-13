import { readFile, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { dirname, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const read = (path) => readFile(resolve(root, path), "utf8");
const pins = JSON.parse(await read("research/upstream-lock.json"));
const sdk = JSON.parse(await read("node_modules/zca-js/package.json"));
assert.equal(sdk.version, pins.repositories["zca-js"].npmVersion);
assert.ok(
  (await read("pnpm-lock.yaml")).includes(
    pins.repositories["zca-js"].npmIntegrity,
  ),
);
const repositories = {};
for (const name of ["zca-js", "mautrix-meta"]) {
  const cwd = resolve(root, "research/upstream", name);
  const git = (...args) =>
    execFileSync("git", args, { cwd, encoding: "utf8" }).trim();
  const commit = git("rev-parse", "HEAD");
  assert.equal(commit, pins.repositories[name].commit, `${name}: pin mismatch`);
  assert.equal(
    git("status", "--porcelain", "--untracked-files=no"),
    "",
    `${name}: modified source`,
  );
  repositories[name] = commit;
}
assert.ok(
  (await read("connectors/messenger-probe/go.mod")).includes(
    "replace go.mau.fi/mautrix-meta => ../../research/upstream/mautrix-meta",
  ),
);
const methods = [
  "getAllFriends",
  "findUser",
  "getFriendRecommendations",
  "getSentFriendRequest",
  "getFriendRequestStatus",
  "sendFriendRequest",
  "acceptFriendRequest",
  "rejectFriendRequest",
  "undoFriendRequest",
  "getAliasList",
  "getArchivedChatList",
];
const files = [
  ...methods.flatMap((name) => [
    `node_modules/zca-js/dist/apis/${name}.js`,
    `node_modules/zca-js/dist/apis/${name}.d.ts`,
    `research/upstream/zca-js/src/apis/${name}.ts`,
  ]),
  "node_modules/zca-js/dist/models/FriendEvent.js",
  "node_modules/zca-js/dist/models/FriendEvent.d.ts",
  "node_modules/zca-js/dist/models/User.d.ts",
  "node_modules/zca-js/dist/utils.js",
  "node_modules/zca-js/dist/apis.js",
  "node_modules/zca-js/dist/apis/listen.js",
  "research/upstream/mautrix-meta/pkg/messagix/socket/database.go",
  "research/upstream/mautrix-meta/pkg/messagix/socket/contacts.go",
  "research/upstream/mautrix-meta/pkg/messagix/socket/threads.go",
  "research/upstream/mautrix-meta/pkg/messagix/table/search.go",
  "research/upstream/mautrix-meta/pkg/messagix/table/threads.go",
  "research/upstream/mautrix-meta/pkg/messagix/table/contacts.go",
  "research/upstream/mautrix-meta/pkg/messagix/table/enums.go",
  "research/upstream/mautrix-meta/pkg/messagix/table/sync_groups.go",
  "research/upstream/mautrix-meta/pkg/connector/startchat.go",
  "research/upstream/mautrix-meta/pkg/connector/ids.go",
  "research/upstream/mautrix-meta/pkg/metaid/ids.go",
];
const sources = {};
for (const file of files) {
  const data = await readFile(resolve(root, file));
  sources[file] = createHash("sha256").update(data).digest("hex");
}
const snapshot = {
  version: 1,
  scope: "source-and-offline-contract-only",
  repositories,
  npm: {
    name: sdk.name,
    version: sdk.version,
    integrity: pins.repositories["zca-js"].npmIntegrity,
  },
  liveVerified: false,
  sources,
};
const target = resolve(root, "docs/g4/source-audit.json");
if (process.argv.length === 3 && process.argv[2] === "--write") {
  await writeFile(target, JSON.stringify(snapshot, null, 2) + "\n");
  console.log(
    `Wrote ${relative(root, target)} (${files.length} source hashes; no live calls).`,
  );
} else {
  assert.equal(process.argv.length, 2, "Only --write is supported");
  assert.deepEqual(
    snapshot,
    JSON.parse(await readFile(target, "utf8")),
    "G4 source contract changed; review before updating evidence",
  );
  console.log(
    `G4 source audit passed (${files.length} source hashes; live remains unverified).`,
  );
}
