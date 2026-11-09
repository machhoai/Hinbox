import test from "node:test";
import assert from "node:assert/strict";
import { FriendEventType, FriendRecommendationsType } from "zca-js";
import { readZaloFriendRequests } from "../../connectors/zalo/contacts.mjs";
import {
  normalizeZaloProfile,
  normalizeReceivedRequests,
  normalizeSentRequests,
  normalizeRelationshipFlags,
  friendEventInvalidation,
} from "../../connectors/zalo/contact-contract.mjs";

const row = (userId = "200") => ({
  userId,
  zaloName: "Tên gốc",
  displayName: "Tên khác",
  avatar: "",
});
test("worker reads only the chosen direction, drops private fields and preserves error 112 as failure", async () => {
  const signal = new AbortController().signal;
  const api = {
    async getFriendRecommendations() {
      return {
        recommItems: [
          { dataInfo: { ...row("300"), recommType: 1 } },
          {
            dataInfo: {
              ...row(),
              avatar: "private-avatar-url",
              phoneNumber: "private-number",
              recommType: 2,
              recommTime: 123,
              recommInfo: { message: "Xin chào" },
            },
          },
        ],
      };
    },
    async getSentFriendRequest() {
      throw Object.assign(new Error("provider details"), { code: 112 });
    },
  };
  assert.deepEqual(await readZaloFriendRequests(api, "incoming", signal), [
    {
      sourceId: "200",
      displayName: "Tên khác",
      profileName: "Tên gốc",
      message: "Xin chào",
      sourceTime: 123,
    },
  ]);
  assert.equal(await readZaloFriendRequests(api, "outgoing", signal), null);
});
test("profile keys use exact source IDs; lookup field names differ; display names do not prove aliases", () => {
  assert.equal(normalizeZaloProfile(row()).alias, null);
  assert.notEqual(
    normalizeZaloProfile(row("200")).sourceId,
    normalizeZaloProfile(row("300")).sourceId,
  );
  assert.equal(
    normalizeZaloProfile(
      { uid: "200", zalo_name: "Tên gốc", display_name: "Tên khác" },
      { lookup: true },
    ).sourceId,
    "200",
  );
  for (const value of [
    200,
    Number.MAX_SAFE_INTEGER + 1,
    "",
    "0",
    "2e2",
    " 200",
  ])
    assert.throws(
      () => normalizeZaloProfile(row(value)),
      /INVALID_CONTACT_PAYLOAD/,
    );
});
test("incoming requests use dataInfo.recommType, never suggested friend or outer item type", () => {
  const incoming = {
    ...row(),
    recommType: FriendRecommendationsType.ReceivedFriendRequest,
    recommTime: 123,
    recommInfo: { message: "Xin chào" },
  };
  const payload = {
    recommItems: [
      { recommItemType: 1, dataInfo: incoming },
      {
        recommItemType: 2,
        dataInfo: {
          ...row("300"),
          recommType: FriendRecommendationsType.RecommendedFriend,
        },
      },
      { recommItemType: 2, dataInfo: { ...row("400"), recommType: 999 } },
    ],
  };
  const result = normalizeReceivedRequests(payload);
  assert.equal(result.coverage, "unverified");
  assert.deepEqual(
    result.requests.map((r) => [r.sourceId, r.direction]),
    [["200", "incoming"]],
  );
  assert.throws(() =>
    normalizeReceivedRequests({
      recommItems: [payload.recommItems[0], payload.recommItems[0]],
    }),
  );
  assert.throws(() => normalizeReceivedRequests({}));
});
test("sent request map keys must match payload IDs; failed responses cannot become empty lists", () => {
  const data = { ...row(), fReqInfo: { message: "Xin chào", time: 123 } };
  assert.equal(
    normalizeSentRequests({ 200: data }).requests[0].direction,
    "outgoing",
  );
  assert.throws(() => normalizeSentRequests({ 300: data }));
  for (const value of [
    null,
    [],
    { code: 112 },
    { error: "private upstream error" },
  ])
    assert.throws(() => normalizeSentRequests(value));
  assert.deepEqual(normalizeSentRequests({}), {
    requests: [],
    coverage: "unverified",
  });
});
test("relationship flags preserve ambiguity until incoming/outgoing meaning is live-verified", () => {
  assert.deepEqual(
    normalizeRelationshipFlags({
      is_friend: 0,
      is_requested: 1,
      is_requesting: 1,
    }),
    {
      isFriend: 0,
      isRequested: 1,
      isRequesting: 1,
      state: "unverified",
    },
  );
  assert.throws(() => normalizeRelationshipFlags({ is_friend: false }));
});
test("incoming event threadId can point to self; derive peer from endpoints and invalidate instead of replaying deltas", () => {
  const incoming = {
    type: FriendEventType.REQUEST,
    threadId: "100",
    isSelf: false,
    data: { fromUid: "200", toUid: "100" },
  };
  const result = friendEventInvalidation(incoming, "100");
  assert.equal(result.peerId, "200");
  assert.deepEqual(friendEventInvalidation(incoming, "100"), result);
  assert.equal(
    friendEventInvalidation(
      { ...incoming, data: { fromUid: "100", toUid: "200" } },
      "100",
    ).peerId,
    "200",
  );
  assert.throws(() =>
    friendEventInvalidation(
      { ...incoming, data: { fromUid: "200", toUid: "300" } },
      "100",
    ),
  );
  assert.throws(() =>
    friendEventInvalidation(
      { ...incoming, data: { fromUid: "100", toUid: "100" } },
      "100",
    ),
  );
});
test("pin/unknown events do not change friendship, and seen requests only request reconciliation", () => {
  for (const type of [
    FriendEventType.PIN_CREATE,
    FriendEventType.PIN_UNPIN,
    FriendEventType.UNKNOWN,
    FriendEventType.BLOCK_CALL,
  ])
    assert.equal(friendEventInvalidation({ type }, "100"), null);
  assert.equal(
    friendEventInvalidation(
      { type: FriendEventType.SEEN_FRIEND_REQUEST, data: ["200"] },
      "100",
    ).peerId,
    null,
  );
  assert.equal(
    friendEventInvalidation(
      { type: FriendEventType.REMOVE, data: "200" },
      "100",
    ).peerId,
    "200",
  );
});
