import { fillGroupMemberNames, zaloGroupMembers } from "./group-members.mjs";
import { createInterface } from "node:readline";
import { randomUUID } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import { Zalo, LoginQRCallbackEventType } from "zca-js";
import { startListener } from "./listener.mjs";
import { richZaloMessage, zaloPatches, zaloReceipts } from "./rich.mjs";
import { executeZaloOperation, imageMetadata } from "./operations.mjs";
import { sendText } from "./send.mjs";
import { FaultAgent } from "../protocol/network.mjs";
import {
  mobileProgress,
  mobileFailure,
  syncOnConnection,
} from "./mobile-sync.mjs";
import { resolveMobileIdentities } from "./mobile-identities.mjs";
import { sessionRejected } from "./auth.mjs";
import { avatarBytes } from "./avatars.mjs";
import { readZaloFriendRequests, streamZaloFriends } from "./contacts.mjs";
import { lookupPhone } from "./phone-lookup.mjs";
import { friendEventInvalidation } from "./contact-contract.mjs";
import { executeFriendAction } from "./friend-actions.mjs";
import { readZaloAliases } from "./aliases.mjs";
import {
  readConversationMutes,
  setConversationMute,
} from "./conversation-mutes.mjs";
import {
  createUnreadMarkReader,
  clearObservedUnreadMark,
} from "./unread-marks.mjs";
const network = new FaultAgent();
const requestSignalScope = new AsyncLocalStorage();
let phoneLookupPending = false;
let friendActionPending = false;
let terminalDuringTest = false;
let outageTimer;
const operations = new Map();
let mobileSync;
let readUnreadMarks;
let unreadWork = Promise.resolve();
let unreadRefreshPending = false;
let muteWork = Promise.resolve();
let muteRefreshPending = false;
function queueMuteWork(task) {
  const result = muteWork.then(task);
  muteWork = result.catch(() => {});
  return result;
}
function canSyncMutes() {
  return api && !stopped && lastPhase === "connected" && !network.offline;
}
function refreshConversationMutes() {
  if (!canSyncMutes() || muteRefreshPending) return;
  muteRefreshPending = true;
  void queueMuteWork(async () => {
    if (!canSyncMutes()) return;
    const updates = await requestSignalScope.run(
      AbortSignal.timeout(8000),
      () => readConversationMutes(api),
    );
    if (canSyncMutes())
      await acknowledged("conversation_mutes", { complete: true, updates });
  })
    .catch(() => {})
    .finally(() => {
      muteRefreshPending = false;
    });
}
function queueUnreadWork(task) {
  const result = unreadWork.then(task);
  unreadWork = result.catch(() => {});
  return result;
}
function refreshUnreadMarks() {
  if (
    !readUnreadMarks ||
    unreadRefreshPending ||
    stopped ||
    lastPhase !== "connected" ||
    network.offline
  )
    return;
  unreadRefreshPending = true;
  void queueUnreadWork(async () => {
    const marks = await readUnreadMarks(AbortSignal.timeout(8000));
    if (!stopped && lastPhase === "connected" && !network.offline)
      await acknowledged("zalo_unread_marks", { marks });
  })
    .catch(() => {})
    .finally(() => {
      unreadRefreshPending = false;
    });
}
let contactsSync;
const startupFriendPages = new Map();
let startupFriendsReadAt = 0;
const friendRequestsLifetime = new AbortController();
function resumeNetwork() {
  clearTimeout(outageTimer);
  if (!api || !network.offline) return;
  network.setOffline(false);
  if (terminalDuringTest) {
    terminalDuringTest = false;
    api.listener.start({ retryOnClose: true });
  }
}
// stdout is exclusively the private host protocol. Never forward provider logs.
for (const method of ["log", "info", "debug", "warn", "error"])
  console[method] = () => {};
const VERSION = 2,
  pending = new Map(),
  names = new Map();
let api,
  started = false,
  stopped = false,
  revision = 0,
  queue = Promise.resolve(),
  queued = 0,
  lastPhase = "idle";
let ownId = "";
let directoryRefreshTimer;
let refreshDirectoryContacts = false;
function invalidateFriendDirectory(refreshContacts) {
  if (refreshContacts) startupFriendPages.clear();
  refreshDirectoryContacts ||= refreshContacts;
  if (directoryRefreshTimer) return;
  directoryRefreshTimer = setTimeout(() => {
    directoryRefreshTimer = undefined;
    write({
      kind: "friend_directory_changed",
      refreshContacts: refreshDirectoryContacts,
    });
    refreshDirectoryContacts = false;
  }, 2000);
}
const write = (value) => {
  if (!stopped)
    process.stdout.write(JSON.stringify({ version: VERSION, ...value }) + "\n");
};
function status(phase, code) {
  lastPhase = phase;
  write({ kind: "status", phase, ...(code ? { code } : {}) });
}
function acknowledged(kind, payload) {
  const id = randomUUID();
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error("HOST_ACK_TIMEOUT"));
    }, 20000);
    pending.set(id, {
      resolve: () => {
        clearTimeout(timer);
        resolve();
      },
    });
    write({ kind, id, ...payload });
  });
}
function fail() {
  if (stopped) return;
  if (!["auth_required", "expired", "declined"].includes(lastPhase))
    status("error", "connector_failed");
  api?.listener.stop();
  setTimeout(() => process.exit(1), 50);
}
async function cacheNames(collectMembers) {
  const snapshots = [];
  let memberCount = 0;
  try {
    for (let page = 1; page <= 10; page++) {
      const friends = await api.getAllFriends(200, page);
      if (!Array.isArray(friends) || friends.length > 200) break;
      startupFriendPages.set(
        page,
        friends.map(({ userId, displayName, zaloName }) => ({
          userId,
          displayName,
          zaloName,
        })),
      );
      startupFriendsReadAt = Date.now();
      for (const friend of friends)
        names.set(
          "user:" + friend.userId,
          friend.displayName || friend.zaloName,
        );
      if (friends.length < 200) break;
    }
  } catch {
    /* Incoming sender metadata remains available. */
  }
  try {
    const ids = Object.keys((await api.getAllGroups()).gridVerMap).slice(
      0,
      2000,
    );
    for (let i = 0; i < ids.length; i += 20) {
      const info = await api.getGroupInfo(ids.slice(i, i + 20));
      for (const [id, group] of Object.entries(info.gridInfoMap)) {
        names.set("group:" + id, group.name);
        if (!collectMembers || memberCount >= 10000) continue;
        const snapshot = zaloGroupMembers(id, group);
        if (snapshot?.members.length) {
          memberCount += snapshot.members.length;
          snapshots.push(snapshot);
        }
      }
    }
  } catch {
    /* Unknown group names retain a source ID label. */
  }
  return snapshots;
}
function ingest(messages, historical) {
  const records = messages
    .map((m) => richZaloMessage(m, names, historical, ownId))
    .filter(Boolean);
  for (let i = 0; i < records.length; i += 25) {
    if (++queued > 256) {
      fail();
      return;
    }
    const batch = records.slice(i, i + 25);
    queue = queue
      .then(() => acknowledged("rich_messages", { messages: batch }))
      .catch(fail)
      .finally(() => queued--);
  }
}
async function start(params) {
  if (started) throw new Error("ALREADY_STARTED");
  started = true;
  revision = params.revision ?? 0;
  const zalo = new Zalo({
    agent: network,
    polyfill(input, options) {
      const signal = requestSignalScope.getStore();
      if (!signal) return network.fetch(input, options);
      return network.fetch(input, {
        ...options,
        signal: options?.signal
          ? AbortSignal.any([options.signal, signal])
          : signal,
      });
    },
    logging: false,
    checkUpdate: false,
    selfListen: true,
    imageMetadataGetter: imageMetadata,
  });
  status("connecting");
  if (params.session) {
    try {
      api = await zalo.login(params.session);
    } catch (error) {
      if (sessionRejected(error)) status("auth_required");
      throw error;
    }
  } else
    api = await zalo.loginQR(undefined, (event) => {
      if (event.type === LoginQRCallbackEventType.QRCodeGenerated) {
        const image = event.data.image.replace(/^data:image\/png;base64,/, "");
        if (image.length <= 1000000 && /^[A-Za-z0-9+/=]+$/.test(image))
          write({ kind: "qr", image });
        else event.actions.abort();
      } else if (event.type === LoginQRCallbackEventType.QRCodeScanned)
        status("scanned");
      else if (event.type === LoginQRCallbackEventType.QRCodeExpired) {
        status("expired");
        event.actions.abort();
      } else if (event.type === LoginQRCallbackEventType.QRCodeDeclined) {
        status("declined");
        event.actions.abort();
      }
    });
  const ctx = api.getContext();
  await acknowledged("checkpoint", {
    revision: ++revision,
    payload: {
      cookie: ctx.cookie.toJSON().cookies,
      imei: ctx.imei,
      userAgent: ctx.userAgent,
    },
  });
  const sourceId = api.getOwnId();
  ownId = String(sourceId);
  let displayName = "Tài khoản Zalo";
  try {
    displayName =
      (await api.getUserInfo(sourceId)).changed_profiles[sourceId]
        ?.displayName || displayName;
  } catch {
    /* Optional display name. */
  }
  await acknowledged("account", { sourceId, displayName });
  status("connecting");
  const snapshots = await cacheNames(params.conversationMemberUpdates === true);
  if (params.conversationMemberUpdates === true) {
    let first = true;
    let memberSync = Promise.resolve();
    const publish = async (snapshots) => {
      const signal = AbortSignal.timeout(15000);
      await requestSignalScope.run(signal, () =>
        fillGroupMemberNames(
          api,
          snapshots,
          (id) => names.get("user:" + id),
          signal,
        ),
      );
      for (const snapshot of snapshots) {
        if (lastPhase !== "connected") break;
        await acknowledged("zalo_member_snapshot", { snapshot });
      }
    };
    api.listener.on("connected", () => {
      if (first) {
        first = false;
        memberSync = memberSync
          .then(async () => {
            await publish(snapshots);
            snapshots.length = 0;
          })
          .catch(() => {});
      } else {
        memberSync = memberSync
          .then(async () => {
            if (lastPhase !== "connected") return;
            const refreshed = await cacheNames(true);
            await publish(refreshed);
          })
          .catch(() => {});
      }
    });
    api.listener.on("group_event", (event) => {
      const threadId = event.threadId;
      if (
        !["join", "leave", "remove_member"].includes(event.type) ||
        typeof threadId !== "string" ||
        !/^[1-9][0-9]{0,31}$/.test(threadId)
      )
        return;
      memberSync = memberSync
        .then(async () => {
          if (lastPhase !== "connected") return;
          const info = await requestSignalScope.run(
            AbortSignal.timeout(12000),
            () => api.getGroupInfo(threadId),
          );
          const snapshot = zaloGroupMembers(
            threadId,
            info.gridInfoMap?.[threadId],
          );
          if (snapshot?.members.length) await publish([snapshot]);
        })
        .catch(() => {});
    });
  }
  for (const [event, state] of [
    ["seen_messages", "read"],
    ["delivered_messages", "delivered"],
  ])
    api.listener.on(event, (values) => {
      const receipts = values.flatMap((value) =>
        zaloReceipts(value, state, ownId),
      );
      for (let i = 0; i < receipts.length; i += 100) {
        const batch = receipts.slice(i, i + 100);
        queue = queue
          .then(() => acknowledged("receipts", { receipts: batch }))
          .catch(fail);
      }
    });
  for (const [event, type] of [
    ["reaction", "reaction"],
    ["undo", "recall"],
  ])
    api.listener.on(event, (value) => {
      const patches = zaloPatches(value, type, ownId, names);
      if (patches.length)
        queue = queue
          .then(() => acknowledged("patches", { patches }))
          .catch(fail);
    });
  api.listener.on("old_reactions", (values) => {
    const patches = values.flatMap((v) => zaloPatches(v, "reaction"));
    for (let i = 0; i < patches.length; i += 100)
      queue = queue
        .then(() =>
          acknowledged("patches", { patches: patches.slice(i, i + 100) }),
        )
        .catch(fail);
  });
  api.listener.on("message", (message) => ingest([message], false));
  api.listener.on("group_event", (event) => {
    if (event.type === "update_avatar" && event.threadId)
      write({
        kind: "avatar_changed",
        identities: [{ sourceId: String(event.threadId), kind: "group" }],
      });
  });
  api.listener.on("old_messages", (messages) => ingest(messages, true));
  if (params.friendDirectoryEvents === true) {
    let directoryConnected = false;
    api.listener.on("connected", () => {
      // Account registration already schedules the initial contacts refresh.
      invalidateFriendDirectory(directoryConnected);
      directoryConnected = true;
    });
    api.listener.on("friend_event", (event) => {
      try {
        if (friendEventInvalidation(event, ownId))
          invalidateFriendDirectory(true);
      } catch {
        // An invalid or foreign event has no bearing on this account's cache.
      }
    });
  }
  if (params.zaloAliasSnapshots === true) {
    let syncingAliases = false;
    const syncAliases = async () => {
      if (syncingAliases || lastPhase !== "connected" || network.offline)
        return;
      syncingAliases = true;
      try {
        const signal = AbortSignal.timeout(20000);
        const aliases = await requestSignalScope.run(signal, () =>
          readZaloAliases(api, signal),
        );
        if (lastPhase === "connected" && !network.offline)
          await acknowledged("zalo_aliases", { aliases });
      } catch {
        // A partial or failed read leaves the previous snapshot intact.
      } finally {
        syncingAliases = false;
      }
    };
    // Run after the listener publishes the connected state.
    api.listener.on("connected", () =>
      queueMicrotask(() => void syncAliases()),
    );
    setInterval(() => void syncAliases(), 300000).unref();
  }
  readUnreadMarks = createUnreadMarkReader(api);
  api.listener.on("connected", () => queueMicrotask(refreshUnreadMarks));
  setInterval(refreshUnreadMarks, 15000).unref();
  api.listener.on("connected", () => queueMicrotask(refreshConversationMutes));
  setInterval(refreshConversationMutes, 15000).unref();
  startListener(api.listener, status, () => {
    if (network.offline) terminalDuringTest = true;
    else fail();
  });
}
const heartbeat = setInterval(() => write({ kind: "heartbeat" }), 10000);
const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
input.on("line", (line) => {
  if (line.length > 8 * 1024 * 1024) return fail();
  try {
    const frame = JSON.parse(line);
    if (frame.version !== VERSION) throw new Error("VERSION");
    if (frame.kind === "ack") {
      const item = pending.get(frame.id);
      if (item) {
        pending.delete(frame.id);
        item.resolve();
      }
    } else if (frame.kind === "start") void start(frame).catch(fail);
    else if (frame.kind === "phone_lookup") {
      if (!/^[\da-f-]{36}$/.test(frame.requestId))
        throw Error("LOOKUP_INVALID");
      const reply = (result) =>
        write({
          kind: "phone_lookup_result",
          requestId: frame.requestId,
          result,
        });
      if (!api || network.offline) reply({ status: "offline" });
      else if (phoneLookupPending) reply({ status: "busy" });
      else {
        phoneLookupPending = true;
        const signal = AbortSignal.timeout(12000);
        void requestSignalScope
          .run(signal, () => lookupPhone(api, frame.phone, signal))
          .then(reply)
          .finally(() => {
            phoneLookupPending = false;
          });
      }
    } else if (frame.kind === "set_conversation_mute") {
      if (!/^[\da-f-]{36}$/.test(frame.id)) throw Error("MUTE_INVALID");
      void queueMuteWork(async () => {
        const result = canSyncMutes()
          ? await requestSignalScope
              .run(AbortSignal.timeout(12000), () =>
                setConversationMute(api, frame),
              )
              .catch(() => null)
          : null;
        await acknowledged("conversation_mute_result", {
          requestId: frame.id,
          confirmedExpiry: result?.confirmedExpiry ?? null,
        });
        if (result && canSyncMutes())
          await acknowledged("conversation_mutes", {
            complete: true,
            updates: result.updates,
          });
      }).catch(fail);
    } else if (frame.kind === "friend_action") {
      if (!/^[\da-f-]{36}$/.test(frame.actionId))
        throw Error("FRIEND_ACTION_INVALID");
      const reply = (result) =>
        acknowledged("friend_action_result", {
          actionId: frame.actionId,
          ...result,
        });
      if (
        !api ||
        lastPhase !== "connected" ||
        network.offline ||
        friendActionPending
      ) {
        void reply({ outcome: "not_dispatched", flags: null }).catch(fail);
      } else {
        friendActionPending = true;
        const signal = AbortSignal.timeout(20000);
        void requestSignalScope
          .run(signal, () => executeFriendAction(api, frame, ownId, signal))
          .finally(() => {
            friendActionPending = false;
          })
          .then(reply)
          .catch(fail);
      }
    } else if (frame.kind === "avatar") {
      let clear = false;
      let errorCode = null;
      void avatarBytes(
        api,
        frame.sourceId,
        frame.scope,
        network.fetch.bind(network),
        (metadata) => {
          clear = metadata.clear;
          errorCode = metadata.code;
        },
      )
        .then((bytes) =>
          write({
            kind: "avatar_result",
            id: frame.id,
            requestId: frame.requestId,
            data: bytes?.toString("base64") ?? null,
            clear,
            errorCode,
          }),
        )
        .catch((error) =>
          write({
            kind: "avatar_result",
            id: frame.id,
            requestId: frame.requestId,
            data: null,
            errorCode: error.avatarCode ?? "download_failed",
          }),
        );
    } else if (frame.kind === "contacts_sync") {
      if (!/^[\da-f-]{36}$/.test(frame.requestId))
        throw Error("CONTACTS_INVALID");
      contactsSync?.abort();
      const controller = new AbortController();
      contactsSync = controller;
      const startupPages = new Map(startupFriendPages);
      startupFriendPages.clear();
      void streamZaloFriends(
        {
          getAllFriends(count, page) {
            if (
              Date.now() - startupFriendsReadAt < 30000 &&
              startupPages.has(page)
            )
              return startupPages.get(page);
            return api.getAllFriends(count, page);
          },
        },
        frame.requestId,
        (page) => acknowledged("contacts_page", page),
        controller.signal,
      )
        .catch(fail)
        .finally(() => {
          if (contactsSync === controller) contactsSync = undefined;
        });
    } else if (frame.kind === "friend_requests_sync") {
      const { requestId, direction } = frame;
      if (
        !/^[\da-f-]{36}$/.test(requestId) ||
        !["incoming", "outgoing"].includes(direction)
      )
        throw Error("FRIEND_REQUESTS_INVALID");
      const signal = friendRequestsLifetime.signal;
      void readZaloFriendRequests(api, direction, signal)
        .then((requests) => {
          if (!signal.aborted)
            return acknowledged("friend_requests_result", {
              requestId,
              direction,
              requests,
            });
        })
        .catch(fail);
    } else if (frame.kind === "network_test") {
      if (!api || network.offline) throw Error("NOT_CONNECTED");
      terminalDuringTest = false;
      network.setOffline(true);
      status("connecting");
      if (!frame.hold) outageTimer = setTimeout(resumeNetwork, 45000);
    } else if (frame.kind === "network_resume") {
      resumeNetwork();
    } else if (frame.kind === "sync_history") {
      api?.listener.emit("sync_history");
    } else if (frame.kind === "mobile_sync") {
      if (mobileSync) {
        if (mobileSync.run !== frame.run)
          void mobileProgress(frame.run, "failed").catch(() => {});
        return;
      }
      const controller = new AbortController();
      mobileSync = { run: frame.run, controller };
      void syncOnConnection(api, frame.run, controller.signal)
        .catch((error) =>
          mobileFailure(frame.run, error, "preparing").catch(() => {}),
        )
        .finally(() => {
          mobileSync = undefined;
        });
    } else if (frame.kind === "cancel_mobile_sync") {
      if (mobileSync?.run === frame.run) mobileSync.controller.abort();
    } else if (frame.kind === "mobile_identities") {
      if (mobileSync) {
        void mobileProgress(frame.run, "failed").catch(() => {});
        return;
      }
      const controller = new AbortController();
      mobileSync = { run: frame.run, controller };
      void mobileProgress(frame.run, "mapping")
        .then(() => resolveMobileIdentities(api, frame.run, controller.signal))
        .then(() => mobileProgress(frame.run, "mapped"))
        .catch((error) =>
          mobileFailure(frame.run, error, "mapping").catch(() => {}),
        )
        .finally(() => {
          mobileSync = undefined;
        });
    } else if (frame.kind === "g3_operation") {
      if (operations.has(frame.id)) throw Error("DUPLICATE_OPERATION");
      const controller = new AbortController();
      operations.set(frame.id, controller);
      const clearUnread = frame.operation === "clear_unread";
      const operation = clearUnread
        ? queueUnreadWork(() => {
            const signal = AbortSignal.any([
              controller.signal,
              AbortSignal.timeout(10000),
            ]);
            return requestSignalScope.run(signal, () =>
              clearObservedUnreadMark(api, readUnreadMarks, frame, signal),
            );
          })
        : executeZaloOperation(
            api,
            frame,
            network.fetch.bind(network),
            controller.signal,
          );
      void operation
        .then((result) => acknowledged("g3_result", result))
        .catch(fail)
        .finally(() => {
          operations.delete(frame.id);
          if (clearUnread) refreshUnreadMarks();
        });
    } else if (frame.kind === "cancel_operation") {
      operations.get(frame.operationId)?.abort();
    } else if (frame.kind === "send_text")
      void sendText(api, frame).then(write).catch(fail);
    else if (frame.kind === "stop") {
      stopped = true;
      contactsSync?.abort();
      friendRequestsLifetime.abort();
      mobileSync?.controller.abort();
      for (const controller of operations.values()) controller.abort();
      clearInterval(heartbeat);
      api?.listener.stop();
      process.exit(0);
    } else throw new Error("METHOD");
  } catch {
    fail();
  }
});
input.on("close", () => {
  stopped = true;
  contactsSync?.abort();
  friendRequestsLifetime.abort();
  clearInterval(heartbeat);
  api?.listener.stop();
  process.exit(0);
});
process.on("unhandledRejection", fail);
