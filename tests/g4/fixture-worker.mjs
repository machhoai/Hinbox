// Synthetic private protocol peer for the Rust actor integration test only.
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";
const checkpoint = randomUUID(),
  account = randomUUID();
const write = (value) =>
  process.stdout.write(JSON.stringify({ version: 2, ...value }) + "\n");
const timer = setInterval(() => write({ kind: "heartbeat" }), 1000);
const input = createInterface({ input: process.stdin });
input.on("line", (line) => {
  const frame = JSON.parse(line);
  if (frame.kind === "start")
    write({
      kind: "checkpoint",
      id: checkpoint,
      revision: 1,
      payload: { fixture: true },
    });
  else if (frame.kind === "ack" && frame.id === checkpoint)
    write({
      kind: "account",
      id: account,
      sourceId: "100",
      displayName: "Fixture account",
    });
  else if (frame.kind === "ack" && frame.id === account)
    write({ kind: "status", phase: "connected" });
  else if (frame.kind === "contacts_sync")
    write({
      kind: "contacts_page",
      id: randomUUID(),
      requestId: frame.requestId,
      page: 1,
      contacts: ["200", "300"].map((sourceId) => ({
        sourceId,
        displayName: "Fixture friend",
        profileName: "Fixture",
      })),
      done: true,
      errorCode: null,
    });
  else if (frame.kind === "stop") {
    clearInterval(timer);
    process.exit(0);
  }
});
input.on("close", () => {
  clearInterval(timer);
  process.exit(0);
});
