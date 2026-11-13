import { openLoginBrowser } from "./default-browser.mjs";
import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
// Dependencies (including browser drivers) must never log into the protocol.
for (const method of ["log", "info", "debug", "warn", "error"])
  console[method] = () => {};
let child,
  browser,
  started = false,
  stopped = false;
const acks = new Map();
const write = (frame) => {
  if (!stopped)
    process.stdout.write(JSON.stringify({ version: 2, ...frame }) + "\n");
};
async function stop(reason = "stopped") {
  if (stopped) return;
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
  await browser?.close().catch(() => {});
  process.stdout.end(() => process.exit(0));
}
async function start(frame) {
  if (started) throw Error("STARTED");
  started = true;
  write({ kind: "status", phase: "connecting" });
  let { session, revision } = frame;
  if (!session) {
    try {
      browser = await openLoginBrowser();
    } catch {
      throw Error("BROWSER_UNAVAILABLE");
    }
    const deadline = Date.now() + 600000;
    while (!stopped && Date.now() < deadline) {
      const cookies = Object.fromEntries(
        (await browser.cookies()).map((c) => [c.name, c.value]),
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
  const timings = {};
  const timingLines = createInterface({
    input: child.stderr,
    crlfDelay: Infinity,
  });
  timingLines.on("line", (line) => {
    const match =
      /^hinbox_perf (bootstrap_load|session_checkpoint|bootstrap_ingest|e2ee_init|history_background) ([0-9]{1,10})$/.exec(
        line,
      );
    if (!match) return;
    timings[match[1]] = { elapsedMs: Number(match[2]), at: Date.now() };
    if (existsSync(new URL("../../.g2/runtime.json", import.meta.url))) {
      try {
        writeFileSync(
          new URL("../../.g2/messenger-startup-timing.json", import.meta.url),
          JSON.stringify({ pid: child.pid, stages: timings }),
        );
      } catch {
        /* Fixed stage labels and elapsed times only. */
      }
    }
  });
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
  // Drain stdout before stopping so a final auth_required frame cannot be lost.
  child.on("close", (exitCode, signal) => {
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
  let historicalRows = 0;
  output.on("line", (line) => {
    if (line.length > 8 * 1024 * 1024) return stop("output_too_large");
    try {
      const value = JSON.parse(line);
      if (value.version !== 2) return stop("output_wrong_version");
      if (value.kind === "rich_messages")
        historicalRows += value.messages.filter(
          (row) => row.message?.historical,
        ).length;
      if (
        value.kind === "status" &&
        /^history_(?:ready|partial|background_loading)$/.test(
          value.code ?? "",
        ) &&
        existsSync(new URL("../../.g2/runtime.json", import.meta.url))
      ) {
        try {
          writeFileSync(
            new URL(
              "../../.g2/messenger-history-runtime.json",
              import.meta.url,
            ),
            JSON.stringify({
              pid: child.pid,
              at: Date.now(),
              status: value.code,
              historicalRows,
            }),
          );
        } catch {
          /* Optional development diagnostics; never include message content. */
        }
      }
      write(value);
    } catch {
      stop("output_invalid_json");
    }
  });
  child.stdin.write(
    JSON.stringify({
      version: 2,
      kind: "start",
      revision,
      session,
      conversationMemberUpdates: frame.conversationMemberUpdates === true,
    }) + "\n",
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
      void start(frame).catch((error) => {
        write({
          kind: "status",
          phase: "error",
          code:
            error?.message === "BROWSER_UNAVAILABLE"
              ? "browser_unavailable"
              : "connector_failed",
        });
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
