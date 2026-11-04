import { chromium } from "playwright-core";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
let child,
  browser,
  started = false,
  stopped = false;
const acks = new Map();
const write = (frame) => {
  if (!stopped)
    process.stdout.write(JSON.stringify({ version: 2, ...frame }) + "\n");
};
function stop(reason = "stopped") {
  const reasons = [
    "stopped",
    "child_input_error",
    "child_spawn_error",
    "output_too_large",
    "output_wrong_version",
    "output_invalid_json",
    "input_invalid",
    "authentication_failed",
    "input_closed",
  ];
  if (existsSync(new URL("../../.g2/runtime.json", import.meta.url))) {
    try {
      writeFileSync(
        new URL("../../.g2/messenger-stop.json", import.meta.url),
        JSON.stringify({
          reason: reasons.includes(reason) ? reason : "stopped",
        }),
      );
    } catch {
      /* Fixed diagnostic labels only. */
    }
  }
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
    { windowsHide: true, stdio: ["pipe", "pipe", "pipe"] },
  );
  child.stdin.on("error", () => stop("child_input_error"));
  child.on("error", () => stop("child_spawn_error"));
  const diagnostic = { panic: null, component: null };
  child.stderr.on("data", (chunk) => {
    const value = chunk.toString();
    if (value.includes("panic:") || value.includes("fatal error:"))
      diagnostic.panic = value.includes("nil pointer")
        ? "nil_pointer"
        : value.includes("concurrent map")
          ? "concurrent_map"
          : value.includes("index out of range")
            ? "index_range"
            : "other";
    if (value.includes("product_rich.go")) diagnostic.component = "rich";
    else if (value.includes("product_operations.go"))
      diagnostic.component = "operations";
    else if (value.includes("securehistory"))
      diagnostic.component = "secure_history";
  });
  child.on("exit", (exitCode, signal) => {
    const marker = new URL("../../.g2/runtime.json", import.meta.url);
    if (existsSync(marker)) {
      try {
        writeFileSync(
          new URL("../../.g2/messenger-runtime.json", import.meta.url),
          JSON.stringify({ exitCode, signal, ...diagnostic }),
        );
      } catch {
        /* No raw stderr or payload is persisted. */
      }
    }
    stop();
  });
  const output = createInterface({ input: child.stdout, crlfDelay: Infinity });
  output.on("line", (line) => {
    if (line.length > 8 * 1024 * 1024) return stop("output_too_large");
    try {
      const value = JSON.parse(line);
      if (value.version !== 2) return stop("output_wrong_version");
      write(value);
    } catch {
      stop("output_invalid_json");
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
        stop("authentication_failed");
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
    stop("input_invalid");
  }
});
input.on("close", () => stop("input_closed"));
