import { normalizeRelationshipFlags } from "./contact-contract.mjs";
import { readZaloFriendRequests } from "./contacts.mjs";

async function relationshipFlags(api, sourceId) {
  const { isFriend, isRequested, isRequesting } = normalizeRelationshipFlags(
    await api.getFriendRequestStatus(sourceId),
  );
  return {
    isFriend: isFriend === 1,
    isRequested: isRequested === 1,
    isRequesting: isRequesting === 1,
  };
}

export async function executeFriendAction(api, frame, ownId, signal) {
  const { action, sourceId, message } = frame;
  const notDispatched = { outcome: "not_dispatched", flags: null };
  if (
    !api ||
    signal.aborted ||
    !["send", "accept", "reject", "undo"].includes(action) ||
    typeof sourceId !== "string" ||
    !/^[1-9][0-9]{0,31}$/.test(sourceId) ||
    sourceId === ownId ||
    typeof message !== "string" ||
    Buffer.byteLength(message) > 512 ||
    /\p{Cc}/u.test(message) ||
    (action !== "send" && message !== "")
  ) {
    return notDispatched;
  }

  try {
    if (action === "send") {
      // Any asserted flag requires a separate relationship check. In particular,
      // the provider can treat a send as acceptance of an incoming request.
      const flags = await relationshipFlags(api, sourceId);
      if (flags.isFriend || flags.isRequested || flags.isRequesting)
        return { outcome: "not_dispatched", flags };
    } else {
      const direction = action === "undo" ? "outgoing" : "incoming";
      const rows = await readZaloFriendRequests(api, direction, signal);
      if (!rows?.some((row) => row.sourceId === sourceId)) return notDispatched;
    }
  } catch {
    return notDispatched;
  }
  if (signal.aborted) return notDispatched;

  let outcome = "unknown";
  try {
    let response;
    switch (action) {
      case "send":
        response = await api.sendFriendRequest(message, sourceId);
        break;
      case "accept":
        response = await api.acceptFriendRequest(sourceId);
        break;
      case "reject":
        response = await api.rejectFriendRequest(sourceId);
        break;
      case "undo":
        response = await api.undoFriendRequest(sourceId);
        break;
    }
    if (response === "" && !signal.aborted) outcome = "acknowledged";
  } catch {
    // The provider may have applied the action before the error arrived.
  }
  let flags = null;
  if (!signal.aborted) {
    try {
      flags = await relationshipFlags(api, sourceId);
    } catch {
      // Preserve the dispatch outcome if the follow-up read fails.
    }
  }
  return { outcome, flags };
}
