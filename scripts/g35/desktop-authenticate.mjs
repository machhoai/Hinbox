import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { dpapi } from "../g0/private.mjs";
import { createQRViewer, openBrowser } from "../g0/qr.mjs";
for (const name of ["log", "warn", "error", "info", "debug"])
  console[name] = () => {};
const run = process.argv[2];
if (!/^[a-f0-9-]{36}$/.test(run ?? "")) process.exit(2);
const root = resolve(".g35/runs", run);
let viewer, abort, timer;
try {
  const config = JSON.parse(
    await dpapi(
      "unprotect",
      await readFile(resolve(root, "desktop-session.dpapi"), "utf8"),
    ),
  );
  const { Zalo, LoginQRCallbackEventType } =
    await import("../../.g35/upstream/runtime/index.js");
  viewer = await createQRViewer();
  openBrowser(viewer.url);
  process.stdout.write('{"phase":"qr_required"}\n');
  timer = setTimeout(() => abort?.(), 5 * 60 * 1000);
  const api = await new Zalo({ logging: false, checkUpdate: false }).loginQR(
    undefined,
    (event) => {
      if (event.actions?.abort) abort = event.actions.abort;
      if (event.type === LoginQRCallbackEventType.QRCodeGenerated)
        viewer.update(event.data.image, "ready");
      if (event.type === LoginQRCallbackEventType.QRCodeScanned)
        viewer.update(null, "scanned");
      if (
        [
          LoginQRCallbackEventType.QRCodeExpired,
          LoginQRCallbackEventType.QRCodeDeclined,
        ].includes(event.type)
      )
        event.actions.abort();
    },
  );
  if (String(api.getOwnId()) !== config.ownId) throw Error("ACCOUNT_MISMATCH");
  const ctx = api.getContext();
  await writeFile(
    resolve(root, "desktop-session.dpapi"),
    await dpapi(
      "protect",
      JSON.stringify({
        ownId: config.ownId,
        session: {
          cookie: ctx.cookie.toJSON().cookies,
          imei: ctx.imei,
          userAgent: ctx.userAgent,
        },
      }),
    ),
    { mode: 0o600 },
  );
  process.stdout.write('{"phase":"authenticated","syncRequested":false}\n');
} catch {
  process.stdout.write('{"phase":"authentication_failed"}\n');
  process.exitCode = 1;
} finally {
  clearTimeout(timer);
  viewer?.close();
}
