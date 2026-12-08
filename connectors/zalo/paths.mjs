import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

export const projectRoot = fileURLToPath(new URL("../../", import.meta.url));
export function mobileRunDirectory(run) {
  if (!/^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(run ?? ""))
    throw Error("INVALID_JOB");
  return resolve(
    process.env.UNIFIEDINBOX_MOBILE_RUNS || resolve(projectRoot, ".g35/runs"),
    run,
  );
}
