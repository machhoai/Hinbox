import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
let child,
  browser,
  started = false,
  stopped = false;
const acks = new Map();
const write = (frame) => {
  if (!stopped)
    process.stdout.write(JSON.stringify({ version: 2, ...frame }) + "\n");
};
function stop() {
  stopped = true;
  child?.kill();
  void browser?.close();
  process.exit(0);
}
async function start(frame) {
  if (started) throw Error("STARTED");
  started = true;
  write({ kind: "status", phase: "connecting" });
  let { session, revision } = frame;
  if (!session) {
    browser = await chromium.launch({ channel: "msedge", headless: false });
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto("https://www.facebook.com/", {
      waitUntil: "domcontentloaded",
      timeout: 60000,
    });
    const deadline = Date.now() + 600000;
    while (!stopped && browser.isConnected() && Date.now() < deadline) {
      const cookies = Object.fromEntries(
        (await context.cookies("https://www.facebook.com/")).map((c) => [
          c.name,
          c.value,
        ]),
      );
      if (["xs", "c_user", "datr"].every((key) => cookies[key])) {
        session = { cookies };
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
    if (!session) throw Error("AUTH_TIMEOUT");
    const id = randomUUID();
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(Error("ACK_TIMEOUT")), 20000);
      acks.set(id, () => {
        clearTimeout(timer);
        resolve();
      });
      write({ kind: "checkpoint", id, revision: ++revision, payload: session });
    });
    await browser.close();
    browser = undefined;
  }
  child = spawn(
    fileURLToPath(
      new URL("../messenger-probe/bin/messenger-g2.exe", import.meta.url),
    ),
    ["--g2"],
    { windowsHide: true, stdio: ["pipe", "pipe", "ignore"] },
  );
  child.stdin.on("error", () => stop());
  child.on("error", () => stop());
  child.on("exit", () => stop());
  const output = createInterface({ input: child.stdout, crlfDelay: Infinity });
  output.on("line", (line) => {
    if (line.length > 8 * 1024 * 1024) return stop();
    try {
      const value = JSON.parse(line);
      if (value.version !== 2) return stop();
      write(value);
    } catch {
      stop();
    }
  });
  child.stdin.write(
    JSON.stringify({ version: 2, kind: "start", revision, session }) + "\n",
  );
}
const heartbeat = setInterval(() => write({ kind: "heartbeat" }), 10000);
heartbeat.unref();
const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
input.on("line", (line) => {
  try {
    if (line.length > 8 * 1024 * 1024) return stop();
    const frame = JSON.parse(line);
    if (frame.version !== 2) return stop();
    if (frame.kind === "stop") return stop();
    if (frame.kind === "start") {
      void start(frame).catch(() => {
        write({ kind: "status", phase: "error" });
        stop();
      });
      return;
    }
    if (frame.kind === "ack" && acks.has(frame.id)) {
      acks.get(frame.id)();
      acks.delete(frame.id);
      return;
    }
    if (!child) return stop();
    child.stdin.write(line + "\n");
  } catch {
    stop();
  }
});
input.on("close", stop);
