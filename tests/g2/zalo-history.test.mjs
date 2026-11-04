import { EventEmitter } from "node:events";
import { bootstrapHistory } from "../../connectors/zalo/history.mjs";
import test from "node:test";
import assert from "node:assert/strict";
test("history follows source cursors and stops repeated pages at a bounded limit", () => {
  const listener = new EventEmitter(),
    requests = [],
    states = [];
  listener.requestOldMessages = (type, cursor) => requests.push([type, cursor]);
  const stop = bootstrapHistory(listener, (state) => states.push(state), {
    maxPages: 2,
  });
  listener.emit("cipher_key", "private");
  listener.emit(
    "old_messages",
    [{ data: { msgId: "99" } }, { data: { msgId: "98" } }],
    0,
  );
  assert.deepEqual(requests, [
    [0, undefined],
    [0, "98"],
  ]);
  listener.emit("old_messages", [{ data: { msgId: "98" } }], 0);
  listener.emit("old_messages", [], 1);
  assert.equal(states.at(-1), "partial");
  assert.equal(requests.length, 3);
  stop();
});
test("history waits for cipher key and serializes user/group requests", () => {
  const listener = new EventEmitter(),
    requests = [],
    states = [];
  listener.requestOldMessages = (type) => requests.push(type);
  const stop = bootstrapHistory(listener, (state) => states.push(state));
  listener.emit("connected");
  assert.deepEqual(requests, []);
  listener.emit("cipher_key", "DO_NOT_FORWARD");
  assert.deepEqual(requests, [0]);
  listener.emit("cipher_key", "DO_NOT_FORWARD");
  assert.deepEqual(requests, [0]);
  listener.emit("old_messages", [], 0);
  assert.deepEqual(requests, [0, 1]);
  listener.emit("old_messages", [], 1);
  assert.equal(states.at(-1), "empty");
  assert.equal(JSON.stringify(states).includes("DO_NOT_FORWARD"), false);
  stop();
  assert.equal(listener.listenerCount("cipher_key"), 0);
});
test("missing user history times out to group history without retrying mutations", async () => {
  const listener = new EventEmitter(),
    requests = [],
    states = [];
  listener.requestOldMessages = (type) => requests.push(type);
  const stop = bootstrapHistory(listener, (state) => states.push(state), {
    timeoutMs: 15,
  });
  listener.emit("cipher_key", "x");
  await new Promise((resolve) => setTimeout(resolve, 45));
  assert.deepEqual(requests, [0, 1]);
  assert.equal(states.at(-1), "partial");
  stop();
});
test("a late response after timeout cannot turn partial into complete or empty", async () => {
  const listener = new EventEmitter(),
    states = [];
  listener.requestOldMessages = () => {};
  const stop = bootstrapHistory(listener, (s) => states.push(s), {
    timeoutMs: 15,
  });
  listener.emit("cipher_key", "private");
  await new Promise((resolve) => setTimeout(resolve, 20));
  listener.emit("old_messages", [], 0);
  listener.emit("old_messages", [], 1);
  assert.equal(states.at(-1), "partial");
  stop();
});
