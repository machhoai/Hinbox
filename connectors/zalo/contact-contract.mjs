// G4.1 internal adapter contract. No I/O, platform mutation, or public IPC.
import { FriendEventType, FriendRecommendationsType } from "zca-js";

function invalid() {
  throw new Error("INVALID_CONTACT_PAYLOAD");
}
function object(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) invalid();
  return value;
}
function id(value) {
  if (typeof value !== "string" || !/^[1-9]\d{0,127}$/.test(value)) invalid();
  return value;
}
function text(value) {
  return typeof value === "string" ? value : "";
}
function timestamp(value) {
  return Number.isSafeInteger(value) && value >= 0 ? value : null;
}
function profile(row, lookup = false) {
  object(row);
  return {
    sourceId: id(lookup ? row.uid : row.userId),
    profileName: text(lookup ? row.zalo_name : row.zaloName),
    displayName: text(lookup ? row.display_name : row.displayName),
    // Display name differences alone do not establish an alias.
    alias: null,
    avatarUrl: text(row.avatar) || null,
  };
}
export function normalizeZaloProfile(row, { lookup = false } = {}) {
  return profile(row, lookup);
}
export function normalizeReceivedRequests(payload) {
  object(payload);
  if (!Array.isArray(payload.recommItems)) invalid();
  const requests = new Map();
  for (const item of payload.recommItems) {
    const data = object(object(item).dataInfo);
    // recommItemType and dataInfo.type are NOT the request classifier.
    if (data.recommType !== FriendRecommendationsType.ReceivedFriendRequest)
      continue;
    const contact = profile(data);
    if (requests.has(contact.sourceId)) invalid();
    requests.set(contact.sourceId, {
      ...contact,
      direction: "incoming",
      message: text(object(data.recommInfo).message),
      sourceTime: timestamp(data.recommTime),
    });
  }
  return { requests: [...requests.values()], coverage: "unverified" };
}
export function normalizeSentRequests(payload) {
  object(payload);
  const requests = Object.entries(payload).map(([key, row]) => {
    const contact = profile(row);
    if (id(key) !== contact.sourceId) invalid();
    const info = object(row.fReqInfo);
    return {
      ...contact,
      direction: "outgoing",
      message: text(info.message),
      sourceTime: timestamp(info.time),
    };
  });
  return { requests, coverage: "unverified" };
}
export function normalizeRelationshipFlags(payload) {
  object(payload);
  // Retain the source flags. Their incoming/outgoing meanings need live proof.
  const flag = (key) => {
    if (payload[key] !== 0 && payload[key] !== 1) invalid();
    return payload[key];
  };
  return {
    isFriend: flag("is_friend"),
    isRequested: flag("is_requested"),
    isRequesting: flag("is_requesting"),
    state: "unverified",
  };
}
export function friendEventInvalidation(event, ownId) {
  object(event);
  id(ownId);
  let peerId;
  if (
    [
      FriendEventType.REQUEST,
      FriendEventType.REJECT_REQUEST,
      FriendEventType.UNDO_REQUEST,
    ].includes(event.type)
  ) {
    const data = object(event.data);
    const from = id(data.fromUid),
      to = id(data.toUid);
    if (from === to || (from !== ownId && to !== ownId)) invalid();
    peerId = from === ownId ? to : from;
  } else if (
    [
      FriendEventType.ADD,
      FriendEventType.REMOVE,
      FriendEventType.BLOCK,
      FriendEventType.UNBLOCK,
    ].includes(event.type)
  ) {
    peerId = id(event.data);
    if (peerId === ownId) invalid();
  } else if (event.type !== FriendEventType.SEEN_FRIEND_REQUEST) {
    // Pin/call-block/unknown events do not establish a friendship change.
    return null;
  }
  // No reliable event version/timestamp: reconcile rather than apply a delta.
  return {
    peerId: peerId ?? null,
    refresh: ["friends", "received_requests", "sent_requests", "relationship"],
  };
}
