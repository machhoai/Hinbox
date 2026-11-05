import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import {
  observeMobileSync,
  waitForMobileSocket,
} from "../../connectors/zalo/mobile-sync.mjs";
const tick = () => new Promise((r) => setImmediate(r));
test("a connected account waits for the first cipher key instead of failing a sync immediately after login", async () => {
  const listener = new EventEmitter();
  listener.ws = {};
  const api = { listener };
  const signal = new AbortController().signal;
  const ready = waitForMobileSocket(api, signal, 1000);
  listener.cipherKey = "fixture";
  listener.emit("cipher_key", "fixture");
  await ready;
  assert.equal(listener.listenerCount("cipher_key"), 0);
});
test("cancelling before the first cipher key removes only the sync waiter", async () => {
  const listener = new EventEmitter();
  listener.ws = {};
  let liveKeys = 0;
  listener.on("cipher_key", () => liveKeys++);
  const abort = new AbortController();
  const waiting = waitForMobileSocket({ listener }, abort.signal, 1000);
  abort.abort();
  await assert.rejects(waiting);
  listener.emit("cipher_key", "fixture");
  assert.equal(liveKeys, 1);
  assert.equal(listener.listenerCount("cipher_key"), 1);
});
function fixture() {
  const ws = new EventEmitter();
  let starts = 0,
    stops = 0;
  const api = {
    listener: {
      ws,
      cipherKey: "fixture-key",
      start() {
        starts++;
      },
      stop() {
        stops++;
      },
    },
  };
  return { api, ws, counts: () => ({ starts, stops }) };
}
function frame(cmd, value) {
  const head = Buffer.alloc(4);
  head[0] = 1;
  head.writeUInt16LE(cmd, 1);
  return Buffer.concat([head, Buffer.from(JSON.stringify(value))]);
}
test("phone sync observes the existing socket without replacing live reception or opening another listener", async () => {
  const f = fixture();
  let live = 0;
  f.ws.on("message", () => live++);
  const events = [];
  const detach = observeMobileSync(
    f.api,
    (e) => events.push(e),
    async (value) => value,
  );
  f.ws.emit("message", frame(501, { data: { messages: [{}] } }));
  f.ws.emit(
    "message",
    frame(601, {
      data: {
        controls: [
          {
            content: {
              act_type: "syncmsgmb",
              act: "user_confirm",
              data: { public_key: "fixture" },
            },
          },
        ],
      },
    }),
  );
  await tick();
  assert.equal(live, 2);
  assert.equal(events.length, 1);
  assert.equal(events[0].type, "user_confirm");
  assert.deepEqual(f.counts(), { starts: 0, stops: 0 });
  detach();
  assert.equal(f.ws.listenerCount("message"), 1);
});
test("malformed, unrelated and late decrypted controls cannot affect the live listener", async () => {
  const f = fixture(),
    events = [];
  let release;
  const detach = observeMobileSync(
    f.api,
    (e) => events.push(e),
    () => new Promise((r) => (release = r)),
  );
  f.ws.emit("message", Buffer.from([1]));
  f.ws.emit("message", frame(601, { data: {} }));
  detach();
  release({
    data: {
      controls: [
        { content: { act_type: "syncmsgmb", act: "syncmsg_info", data: {} } },
      ],
    },
  });
  await tick();
  assert.equal(events.length, 0);
  assert.deepEqual(f.counts(), { starts: 0, stops: 0 });
});
test("an unavailable socket fails locally without stopping the account", () => {
  const f = fixture();
  f.api.listener.ws = null;
  assert.throws(
    () =>
      observeMobileSync(
        f.api,
        () => {},
        () => {},
      ),
    /NOT_CONNECTED/,
  );
  assert.deepEqual(f.counts(), { starts: 0, stops: 0 });
});
