// Offline synthetic protocol peer. Never imports provider code or accesses the network.
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";
let stage = 0;
const ids = [randomUUID(), randomUUID(), randomUUID()];
const send = (frame) =>
  process.stdout.write(JSON.stringify({ version: 2, ...frame }) + "\n");
const lines = createInterface({ input: process.stdin });
lines.on("line", (line) => {
  const frame = JSON.parse(line);
  if (frame.kind === "send_text") {
    if (frame.body === "Synthetic disconnect during dispatch") process.exit(0);
    send({
      kind: "send_result",
      id: frame.id,
      state: "accepted",
      providerId: "synthetic-sent",
    });
    return;
  }
  if (frame.kind === "stop") {
    process.exit(0);
  }
  if (frame.kind === "start") {
    send({
      kind: "checkpoint",
      id: ids[0],
      revision: frame.revision + 1,
      payload: { fixture: true, secret: "OFFLINE_ONLY" },
    });
    stage = 1;
  } else if (frame.kind === "ack" && stage === 1 && frame.id === ids[0]) {
    send({
      kind: "account",
      id: ids[1],
      sourceId: "offline42",
      displayName: "Synthetic G2 test",
    });
    stage = 2;
  } else if (frame.kind === "ack" && stage === 2 && frame.id === ids[1]) {
    const message = {
      threadId: "123",
      sourceId: "new",
      kind: "user",
      title: "Synthetic thread",
      body: "Synthetic text",
      contentType: "text",
      sourceTime: 200,
      selfSent: false,
      historical: false,
    };
    send({
      kind: "messages",
      id: ids[2],
      messages: [
        message,
        message,
        { ...message, sourceId: "old", sourceTime: 100, historical: true },
      ],
    });
    stage = 3;
  } else if (frame.kind === "ack" && stage === 3 && frame.id === ids[2]) {
    send({ kind: "status", phase: "connected" });
    stage = 4;
  }
});
lines.on("close", () => process.exit(0));
