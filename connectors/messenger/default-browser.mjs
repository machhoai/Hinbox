import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { chromium } from "playwright-core";

const execute = promisify(execFile);

// Read the chosen HTTPS handler; never execute the registry command or reuse
// the user's everyday profile. Login cookies only go to the private host pipe.
export function browserFromCommand(command) {
  const executablePath =
    command.match(/^\s*"([^"]+\.exe)"/i)?.[1] ??
    command.match(/^\s*(.+?\.exe)(?:\s|$)/i)?.[1];
  if (!executablePath) throw Error("DEFAULT_BROWSER_UNAVAILABLE");
  const name = executablePath.split(/[\\/]/).at(-1).toLowerCase();
  if (name === "firefox.exe") return { engine: "firefox", executablePath };
  if (
    [
      "chrome.exe",
      "msedge.exe",
      "brave.exe",
      "vivaldi.exe",
      "opera.exe",
      "launcher.exe",
      "browser.exe",
    ].includes(name)
  )
    return { engine: "chromium", executablePath };
  throw Error("DEFAULT_BROWSER_UNSUPPORTED");
}

export async function defaultBrowser() {
  if (process.platform !== "win32") throw Error("DEFAULT_BROWSER_UNSUPPORTED");
  const script = `
$ErrorActionPreference = 'Stop'
$progId = (Get-ItemProperty -LiteralPath 'HKCU:\\Software\\Microsoft\\Windows\\Shell\\Associations\\UrlAssociations\\https\\UserChoice').ProgId
$key = [Microsoft.Win32.Registry]::ClassesRoot.OpenSubKey($progId + '\\shell\\open\\command')
if (-not $key) { throw 'Default browser not found' }
try { [Console]::OutputEncoding = [Text.Encoding]::UTF8; [Console]::Write($key.GetValue('')) } finally { $key.Close() }
`;
  const { stdout } = await execute(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-EncodedCommand",
      Buffer.from(script, "utf16le").toString("base64"),
    ],
    { windowsHide: true, timeout: 15000 },
  );
  return browserFromCommand(stdout);
}

export async function openLoginBrowser() {
  const selected = await defaultBrowser();
  if (selected.engine === "chromium") {
    const browser = await chromium.launch({
      executablePath: selected.executablePath,
      headless: false,
    });
    const context = await browser.newContext();
    try {
      const page = await context.newPage();
      await page.goto("https://www.facebook.com/", {
        waitUntil: "domcontentloaded",
        timeout: 60000,
      });
      return {
        close: () => browser.close(),
        cookies: () => context.cookies("https://www.facebook.com/"),
      };
    } catch (error) {
      await browser.close();
      throw error;
    }
  }
  // Stock Firefox uses its native WebDriver. Selenium Manager obtains and
  // caches the matching driver instead of downloading a different browser.
  const { Builder } = await import("selenium-webdriver");
  const firefox = await import("selenium-webdriver/firefox.js");
  const options = new firefox.Options().setBinary(selected.executablePath);
  const service = new firefox.ServiceBuilder().setStdio("ignore");
  const driver = await new Builder()
    .disableEnvironmentOverrides()
    .forBrowser("firefox")
    .setFirefoxOptions(options)
    .setFirefoxService(service)
    .build();
  try {
    await driver.manage().setTimeouts({ pageLoad: 60000 });
    await driver.get("https://www.facebook.com/");
    return {
      close: () => driver.quit(),
      cookies: () => driver.manage().getCookies(),
    };
  } catch (error) {
    await driver.quit();
    throw error;
  }
}
