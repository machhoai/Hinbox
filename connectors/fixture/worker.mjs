// Synthetic, offline G1 contract worker. Never imports or authenticates providers.
import { createInterface } from "node:readline";
const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
const emit = (value) => process.stdout.write(JSON.stringify(value) + "\n");
const mode = process.argv[2] ?? "normal";
let pending;
for await (const line of lines) {
  let request;
  try {
    request = JSON.parse(line);
  } catch {
    process.exitCode = 2;
    break;
  }
  if (
    request.kind === "checkpoint_ack" &&
    pending &&
    request.id === pending.id
  ) {
    emit({
      version: 1,
      kind: "response",
      id: pending.id,
      result: { checkpointed: request.revision },
    });
    pending = null;
    continue;
  }
  if (request.kind === "cancel") continue;
  if (
    request.version !== 1 ||
    request.kind !== "request" ||
    typeof request.id !== "string"
  )
    break;
  if (mode === "crash") process.exit(3);
  if (mode === "hang") continue;
  if (mode === "invalid") {
    emit({ version: 99, kind: "response", id: request.id, result: {} });
    continue;
  }
  if (mode === "oversize") {
    process.stdout.write("x".repeat(8 * 1024 * 1024 + 1) + "\n");
    continue;
  }
  if (request.method === "ping")
    emit({
      version: 1,
      kind: "response",
      id: request.id,
      result: { fixture: true, connected: false },
    });
  else if (request.method === "checkpoint") {
    pending = request;
    emit({
      version: 1,
      kind: "checkpoint",
      id: request.id,
      revision: request.params.revision,
      payload: { fixture: true, state: "synthetic-key-state" },
    });
  } else if (request.method === "shutdown") {
    emit({
      version: 1,
      kind: "response",
      id: request.id,
      result: { stopped: true },
    });
    break;
  }
}
