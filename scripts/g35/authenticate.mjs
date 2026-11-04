import { Zalo, LoginQRCallbackEventType } from "zca-js";
import { saveSession } from "../g0/private.mjs";
import { createQRViewer, openBrowser } from "../g0/qr.mjs";
for (const name of ["log", "warn", "error", "info", "debug"])
  console[name] = () => {};
const viewer = await createQRViewer();
try {
  openBrowser(viewer.url);
  const api = await new Zalo({ logging: false, checkUpdate: false }).loginQR(
    undefined,
    (event) => {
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
  const ctx = api.getContext();
  await saveSession("zalo", {
    cookie: ctx.cookie.toJSON().cookies,
    imei: ctx.imei,
    userAgent: ctx.userAgent,
  });
  process.stdout.write(
    '{"code":"authenticated","sync_requested":false,"listener_started":false}\n',
  );
} catch {
  process.stdout.write('{"code":"authentication_failed"}\n');
  process.exitCode = 1;
} finally {
  viewer.close();
}
