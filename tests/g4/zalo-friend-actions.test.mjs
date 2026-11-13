import assert from "node:assert/strict";
import test from "node:test";
import { FriendRecommendationsType } from "zca-js";
import { executeFriendAction } from "../../connectors/zalo/friend-actions.mjs";

const peer = "200";
const own = "100";
const signal = new AbortController().signal;
const emptyFlags = { is_friend: 0, is_requested: 0, is_requesting: 0 };
const row = { userId: peer, displayName: "Synthetic" };

test("each explicit action uses its exact provider method and reads flags afterward", async () => {
  for (const [action, method] of [
    ["send", "sendFriendRequest"],
    ["accept", "acceptFriendRequest"],
    ["reject", "rejectFriendRequest"],
    ["undo", "undoFriendRequest"],
  ]) {
    const calls = [];
    const api = {
      async getFriendRequestStatus(id) {
        assert.equal(id, peer);
        calls.push("flags");
        return emptyFlags;
      },
      async getFriendRecommendations() {
        calls.push("incoming");
        return {
          recommItems: [
            {
              dataInfo: {
                ...row,
                recommType: FriendRecommendationsType.ReceivedFriendRequest,
                recommInfo: {},
              },
            },
          ],
        };
      },
      async getSentFriendRequest() {
        calls.push("outgoing");
        return { [peer]: { ...row, fReqInfo: {} } };
      },
      async [method](...args) {
        assert.deepEqual(args, action === "send" ? ["Xin chào", peer] : [peer]);
        calls.push(method);
        return "";
      },
    };
    const result = await executeFriendAction(
      api,
      {
        action,
        sourceId: peer,
        message: action === "send" ? "Xin chào" : "",
      },
      own,
      signal,
    );
    assert.equal(result.outcome, "acknowledged");
    assert.deepEqual(calls, [
      action === "send" ? "flags" : action === "undo" ? "outgoing" : "incoming",
      method,
      "flags",
    ]);
  }
});

test("an asserted relationship flag or absent invitation blocks dispatch", async () => {
  const api = {
    async getFriendRequestStatus() {
      return { ...emptyFlags, is_requesting: 1 };
    },
    async getSentFriendRequest() {
      return {};
    },
  };
  for (const action of ["send", "undo"]) {
    const result = await executeFriendAction(
      api,
      { action, sourceId: peer, message: "" },
      own,
      signal,
    );
    assert.equal(result.outcome, "not_dispatched");
  }
});

test("an error after provider dispatch stays unknown and is never retried", async () => {
  let dispatches = 0;
  let reads = 0;
  const api = {
    async getFriendRequestStatus() {
      reads++;
      return emptyFlags;
    },
    async sendFriendRequest() {
      dispatches++;
      throw Object.assign(Error("synthetic"), { code: 222 });
    },
  };
  const result = await executeFriendAction(
    api,
    { action: "send", sourceId: peer, message: "" },
    own,
    signal,
  );
  assert.equal(result.outcome, "unknown");
  assert.equal(dispatches, 1);
  assert.equal(reads, 2);
});
