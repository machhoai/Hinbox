import { test } from "node:test";
import assert from "node:assert/strict";
import { browserFromCommand } from "../../connectors/messenger/default-browser.mjs";
import { sessionRejected } from "../../connectors/zalo/auth.mjs";

test("uses the registered executable instead of hardcoding Edge or running its arguments", () => {
  for (const executable of ["chrome", "msedge", "brave", "vivaldi", "opera"]) {
    const path = `C:\\Program Files\\Browser\\${executable}.exe`;
    assert.deepEqual(browserFromCommand(`"${path}" --single-argument "%1"`), {
      engine: "chromium",
      executablePath: path,
    });
  }
  assert.deepEqual(
    browserFromCommand(
      '"C:\\Program Files\\Mozilla Firefox\\firefox.exe" -osint -url "%1"',
    ),
    {
      engine: "firefox",
      executablePath: "C:\\Program Files\\Mozilla Firefox\\firefox.exe",
    },
  );
  assert.throws(
    () => browserFromCommand('"C:\\unknown.exe" "%1"'),
    /UNSUPPORTED/,
  );
  assert.throws(() => browserFromCommand("rundll32 url.dll"), /UNAVAILABLE/);
});

test("Zalo credential rejection differs from temporary connectivity failures", () => {
  assert.equal(sessionRejected(Error("Đăng nhập thất bại")), true);
  for (const message of [
    "fetch failed",
    "ETIMEDOUT",
    "Failed to fetch login info: Service Unavailable",
    "Failed to fetch server info: error",
  ]) {
    assert.equal(sessionRejected(Error(message)), false);
  }
});
