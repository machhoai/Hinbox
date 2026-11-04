import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { Zalo } from "zca-js";
import { dpapi, loadSession } from "../g0/private.mjs";
import { stageTransfer } from "./staging.mjs";
import { authenticatedTransferFetch } from "./download.mjs";
for (const name of ["log", "warn", "error", "info", "debug"])
  console[name] = () => {};
const run = process.argv[2];
if (!/^[a-f\d-]{36}$/.test(run ?? "")) throw new Error("RUN_ID_REQUIRED");
const root = resolve(".g35/runs", run);
try {
  const key = JSON.parse(
    await dpapi(
      "unprotect",
      await readFile(resolve(root, "transfer-key.dpapi"), "utf8"),
    ),
  );
  const data = JSON.parse(
    await dpapi(
      "unprotect",
      await readFile(resolve(root, "announcement.dpapi"), "utf8"),
    ),
  );
  const api = await new Zalo({ logging: false, checkUpdate: false }).login(
    await loadSession("zalo"),
  );
  if (api.getOwnId() !== key.ownId) throw new Error("ACCOUNT_MISMATCH");
  const result = await stageTransfer(
    data,
    key.publicKey,
    (value) => dpapi("protect", value),
    AbortSignal.timeout(120000),
    authenticatedTransferFetch(api.getContext(), key.publicKey, data),
    resolve(root, "staging"),
  );
  await writeFile(
    resolve(root, "download-evidence.json"),
    JSON.stringify(result, null, 2),
  );
  process.stdout.write(JSON.stringify(result) + "\n");
} catch (error) {
  process.stdout.write(
    JSON.stringify({
      code: /^[A-Z_]{3,60}$/.test(error.message)
        ? error.message
        : "DOWNLOAD_FAILED",
    }) + "\n",
  );
  process.exitCode = 1;
}
