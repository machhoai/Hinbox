import test from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, readFile, rm } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { resolve, dirname } from "node:path";
import {
  mobileRunDirectory,
  projectRoot,
} from "../../connectors/zalo/paths.mjs";
const execute = promisify(execFile);
test("pnpm desktop cwd writes sync progress beside the host job, not under src-tauri", async () => {
  const run = randomUUID(),
    dir = mobileRunDirectory(run);
  assert.equal(dirname(dir), resolve(projectRoot, ".g35/runs"));
  await mkdir(dir, { recursive: true });
  try {
    const module = new URL(
      "../../connectors/zalo/mobile-sync.mjs",
      import.meta.url,
    ).href;
    await execute(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `import {mobileProgress} from ${JSON.stringify(module)};await mobileProgress(${JSON.stringify(run)},'requesting_phone');`,
      ],
      { cwd: resolve(projectRoot, "src-tauri"), windowsHide: true },
    );
    assert.deepEqual(
      JSON.parse(await readFile(resolve(dir, "progress.json"), "utf8")),
      { phase: "requesting_phone", bytes: 0 },
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
  assert.throws(() => mobileRunDirectory("../escape"), /INVALID_JOB/);
});
