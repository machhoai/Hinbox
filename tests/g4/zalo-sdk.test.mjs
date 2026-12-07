// Exercise the installed pinned SDK, with every transport replaced before use.
// No credentials, login, live listener, or real service URLs.
import test from "node:test";
import assert from "node:assert/strict";
import { createContext } from "../../node_modules/zca-js/dist/context.js";
import { encodeAES, decodeAES } from "../../node_modules/zca-js/dist/utils.js";
import { API } from "../../node_modules/zca-js/dist/apis.js";
import { GroupMessage } from "../../node_modules/zca-js/dist/models/Message.js";
import { ThreadType } from "../../node_modules/zca-js/dist/models/Enum.js";
import { MuteAction, MuteDuration } from "../../node_modules/zca-js/dist/apis/setMute.js";
import { readConversationMutes, setConversationMute } from "../../connectors/zalo/conversation-mutes.mjs";

test("Zalo mute readback keeps user and group separate and only confirms the requested state", async () => {
  const start = Math.floor(Date.now() / 1000);
  const data = {
    chatEntries: [{ id: "42", duration: -1 }],
    groupChatEntries: [{ id: "42", duration: 3600, startTime: start }],
  };
  const writes = [];
  const api = {
    getMute: async () => data,
    setMute: async (...args) => writes.push(args),
  };
  assert.deepEqual(await readConversationMutes(api), [
    { threadId: "42", threadKind: "user", expiresAt: -1 },
    { threadId: "42", threadKind: "group", expiresAt: (start + 3600) * 1000 },
  ]);
  const command = { threadId: "42", threadKind: "group", muteExpiresAt: 0 };
  assert.equal((await setConversationMute(api, command)).confirmedExpiry, null);
  data.groupChatEntries = [];
  assert.equal((await setConversationMute(api, command)).confirmedExpiry, 0);
  assert.deepEqual(writes[0], [{ action: MuteAction.UNMUTE, duration: -1 }, "42", ThreadType.Group]);
});

function fixture({ data = "", code = 0, http = 200 } = {}) {
  const calls = [];
  const ctx = {
    ...createContext(),
    secretKey: Buffer.alloc(16, 1).toString("base64"),
    imei: "fixture-device",
    language: "vi",
    userAgent: "fixture-agent",
    cookie: { getCookieString: async () => "fixture-cookie" },
    settings: { features: { sharefile: {} } },
  };
  ctx.options.logging = false;
  ctx.options.polyfill = async (url, options) => {
    const parsed = new URL(url);
    assert.equal(parsed.hostname, "sdk.invalid");
    const encrypted =
      options.body?.get("params") ?? parsed.searchParams.get("params");
    calls.push({
      path: parsed.pathname,
      method: options.method ?? "GET",
      params: JSON.parse(decodeAES(ctx.secretKey, encrypted)),
    });
    return new Response(
      JSON.stringify({
        error_code: 0,
        data: encodeAES(
          ctx.secretKey,
          JSON.stringify({
            error_code: code,
            error_message: "fixture-error",
            data,
          }),
        ),
      }),
      { status: http },
    );
  };
  // Construct only the tested API factory; no login or websocket is started.
  const service = {
    zpwServiceMap: {
      profile: ["https://sdk.invalid"],
      friend: ["https://sdk.invalid"],
      alias: ["https://sdk.invalid"],
      chat: ["https://sdk.invalid"],
      group: ["https://sdk.invalid"],
      file: ["https://sdk.invalid"],
    },
  };
  return { ctx, service, calls };
}
test("group text serializes personal, multiple and everyone mentions with unchanged UTF-16 ranges", async () => {
  const msg = "😀 @Ánh🚀 @An @Mọi người";
  const entries = [
    { uid: "101", pos: 3, len: 6 },
    { uid: "102", pos: 10, len: 3 },
    { uid: "-1", pos: 14, len: 10 },
  ];
  assert.deepEqual(
    entries.map(({ pos, len }) => msg.slice(pos, pos + len)),
    ["@Ánh🚀", "@An", "@Mọi người"],
  );
  for (const mentions of [[entries[0]], entries.slice(0, 2), [entries[2]]]) {
    const { calls } = await invoke("sendMessage", [
      { msg, mentions },
      "200",
      ThreadType.Group,
    ]);
    const expected = mentions.map((row) => ({
      ...row,
      type: row.uid === "-1" ? 1 : 0,
    }));
    assert.equal(calls[0].path, "/api/group/mention");
    assert.equal(calls[0].params.message, msg);
    assert.deepEqual(JSON.parse(calls[0].params.mentionInfo), expected);
    const received = new GroupMessage("99", {
      idTo: "200",
      uidFrom: "100",
      content: msg,
      mentions: expected,
    });
    assert.deepEqual(received.data.mentions, expected);
    assert.equal(received.data.content, msg);
  }
  const plain = await invoke("sendMessage", [{ msg }, "200", ThreadType.Group]);
  assert.equal(plain.calls[0].path, "/api/group/sendmsg");
  const privateChat = await invoke("sendMessage", [
    { msg, mentions: entries },
    "200",
    ThreadType.User,
  ]);
  assert.equal(privateChat.calls[0].path, "/api/message/sms");
  assert.equal(privateChat.calls[0].params.mentionInfo, undefined);
});
async function invoke(name, args, response) {
  const f = fixture(response);
  const module = await import(`../../node_modules/zca-js/dist/apis/${name}.js`);
  const api = module[`${name}Factory`](f.ctx, f.service);
  const data = await api(...args);
  return { data, calls: f.calls };
}
test("Zalo mute sends the correct conversation type, action and duration", async () => {
  for (const [threadType, muteType] of [[ThreadType.User, 1], [ThreadType.Group, 2]]) {
    for (const [action, duration, wireAction, wireDuration] of [
      [MuteAction.MUTE, MuteDuration.ONE_HOUR, 1, 3600],
      [MuteAction.MUTE, MuteDuration.FOREVER, 1, -1],
      [MuteAction.UNMUTE, MuteDuration.ONE_HOUR, 3, -1],
    ]) {
      const { data, calls } = await invoke("setMute", [
        { action, duration }, "9007199254740993", threadType,
      ]);
      assert.equal(data, "");
      assert.equal(calls.length, 1);
      const { path, method, params } = calls[0];
      assert.equal(path, "/api/social/profile/setmute");
      assert.equal(method, "POST");
      assert.equal(params.toid, "9007199254740993");
      assert.equal(params.muteType, muteType);
      assert.equal(params.action, wireAction);
      assert.equal(params.duration, wireDuration);
      assert.ok(Number.isInteger(params.startTime) && params.startTime > 0);
    }
  }
  await assert.rejects(invoke("setMute", [{}, "100", ThreadType.User], { code: 216 }));
});

test("Zalo getMute keeps personal and group entries separate", async () => {
  const entry = { id: "100", startTime: 1700000000, systemTime: 1700000100, currentTime: 1700000100, muteMode: 1 };
  const expected = {
    chatEntries: [{ ...entry, duration: 3600 }],
    groupChatEntries: [{ ...entry, duration: -1 }],
  };
  const { data, calls } = await invoke("getMute", [], { data: expected });
  assert.deepEqual(data, expected);
  assert.deepEqual(calls, [{
    path: "/api/social/profile/getmute", method: "GET", params: { imei: "fixture-device" },
  }]);
});
test("installed API has the nine planned methods and no invented getReceivedFriendRequest", () => {
  const source = API.toString();
  for (const name of [
    "findUser",
    "getAllFriends",
    "getFriendRecommendations",
    "getSentFriendRequest",
    "getFriendRequestStatus",
    "sendFriendRequest",
    "acceptFriendRequest",
    "rejectFriendRequest",
    "undoFriendRequest",
  ])
    assert.ok(source.includes(`this.${name} =`), name);
  assert.equal(source.includes("this.getReceivedFriendRequest ="), false);
});
test("friend paging is count,page and returns an array without a completion cursor", async () => {
  const r = await invoke("getAllFriends", [200, 2], {
    data: [{ userId: "200" }],
  });
  assert.deepEqual(r.data, [{ userId: "200" }]);
  assert.deepEqual(r.calls[0], {
    path: "/api/social/friend/getfriends",
    method: "GET",
    params: {
      incInvalid: 1,
      page: 2,
      count: 200,
      avatar_size: 120,
      actiontime: 0,
      imei: "fixture-device",
    },
  });
});
test("received and sent lists use different endpoints and request status is scoped by fid", async () => {
  for (const [name, args, path] of [
    ["getFriendRecommendations", [], "/api/friend/recommendsv2/list"],
    ["getSentFriendRequest", [], "/api/friend/requested/list"],
    ["getFriendRequestStatus", ["200"], "/api/friend/reqstatus"],
  ]) {
    const r = await invoke(name, args, { data: {} });
    assert.equal(r.calls[0].path, path);
    assert.equal(r.calls[0].method, "GET");
    if (name === "getFriendRequestStatus")
      assert.equal(r.calls[0].params.fid, "200");
  }
});
test("phone lookup only converts initial zero for vi and keeps UserBasic response fields", async () => {
  const data = { uid: "200", zalo_name: "Tên", display_name: "Tên hiển thị" };
  const r = await invoke("findUser", ["0900000000"], { data });
  assert.equal(r.calls[0].params.phone, "84900000000");
  assert.equal(r.calls[0].params.reqSrc, 40);
  assert.deepEqual(r.data, data);
});
test("four mutations use POST and exact target fields; send order is message,userId", async () => {
  for (const [name, args, path, field] of [
    ["sendFriendRequest", ["Xin chào", "200"], "sendreq", "toid"],
    ["acceptFriendRequest", ["200"], "accept", "fid"],
    ["rejectFriendRequest", ["200"], "reject", "fid"],
    ["undoFriendRequest", ["200"], "undo", "fid"],
  ]) {
    const r = await invoke(name, args);
    assert.equal(r.data, "");
    assert.equal(r.calls.length, 1);
    assert.equal(r.calls[0].method, "POST");
    assert.equal(r.calls[0].path, `/api/friend/${path}`);
    assert.equal(r.calls[0].params[field], "200");
    if (name === "sendFriendRequest")
      assert.equal(r.calls[0].params.msg, "Xin chào");
  }
});
test("112/216/222 and HTTP failures reject; SDK neither converts to empty/success nor retries", async () => {
  for (const [name, args, code] of [
    ["getSentFriendRequest", [], 112],
    ["findUser", ["0900000000"], 216],
    ["sendFriendRequest", ["Xin chào", "200"], 222],
  ]) {
    const f = fixture({ code });
    const module = await import(
      `../../node_modules/zca-js/dist/apis/${name}.js`
    );
    await assert.rejects(
      module[`${name}Factory`](f.ctx, f.service)(...args),
      (error) => error.code === code,
    );
    assert.equal(f.calls.length, 1);
  }
  await assert.rejects(invoke("getAllFriends", [200, 1], { http: 429 }));
});
