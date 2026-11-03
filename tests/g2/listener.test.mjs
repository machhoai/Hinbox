import { test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { startListener } from "../../connectors/zalo/listener.mjs";
test("reconnected sockets wait for a fresh cipher key and redo catch-up once", () => {
  const listener = new EventEmitter();
  const requested = [];
  const states = [];
  listener.start = (options) => assert.equal(options.retryOnClose, true);
  listener.stop = () => {};
  listener.requestOldMessages = (type) => requested.push(type);
  const stop = startListener(
    listener,
    (phase) => states.push(phase),
    () => assert.fail("unexpected close"),
  );
  listener.emit("connected");
  listener.emit("cipher_key");
  listener.emit("old_messages", [], 0);
  listener.emit("old_messages", [], 1);
  assert.deepEqual(requested, [0, 1]);
  listener.emit("disconnected");
  listener.emit("connected");
  assert.deepEqual(requested, [0, 1]);
  listener.emit("cipher_key");
  listener.emit("old_messages", [], 0);
  listener.emit("old_messages", [], 1);
  assert.deepEqual(requested, [0, 1, 0, 1]);
  assert.equal(listener.listenerCount("cipher_key"), 1);
  assert.ok(states.includes("connecting"));
  stop();
});
