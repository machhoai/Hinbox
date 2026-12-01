import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  mediaURL,
  fetchMedia,
  writeDownloaded,
  MAX_MEDIA_BYTES,
} from "../../connectors/protocol/media.mjs";
import { executeZaloOperation } from "../../connectors/zalo/operations.mjs";
import { richZaloMessage, zaloPatches } from "../../connectors/zalo/rich.mjs";

test("Zalo renders source call records, link previews and named notices", () => {
  const rich = (msgType, content) => richZaloMessage({
    type: 0,
    threadId: "123",
    data: { msgId: "test", ts: 1000, uidFrom: "123", msgType, content },
  }, new Map(), true, "42");
  const call = rich("chat.recommended", {
    action: "recommened.calltime",
    params: JSON.stringify({ calltype: 1, duration: 125 }),
  });
  assert.equal(call.message.contentType, "call");
  assert.equal(call.message.body, "Gọi video 2:05");
  assert.equal(call.message.historical, true);
  assert.equal(rich("chat.recommended", {
    action: "recommened.misscall", params: { calltype: 0, reason: 2 },
  }).message.body, "Cuộc gọi thoại nhỡ");
  const link = rich("chat.recommended", {
    action: "recommened.link",
    href: "https://example.org/story",
    thumb: "https://images.zdn.vn/thumb.jpg",
    params: { mediaTitle: "Bài viết" },
  });
  assert.equal(link.context.linkPreviews[0].title, "Bài viết");
  assert.equal(link.context.linkPreviews[0].thumbnailKey, link.attachments[0].sourceKey);
  assert.equal(rich("chat.link", {
    href: "https://example.org/story",
    thumb: "https://example.org/third-party.jpg",
  }).attachments.length, 0);
  assert.equal(rich("chat.link", { href: "javascript:alert(1)" }).context.linkPreviews, undefined);
  const notice = rich("webchat", {
    action: "msginfo.actionlist",
    params: {
      msg: { vi: "%1$s đã đổi tên nhóm" },
      highLightsV2: [{ type: 0, uid: "42" }],
    },
  });
  assert.equal(notice.message.contentType, "system");
  assert.equal(notice.message.body, "Bạn đã đổi tên nhóm");
});

test("Zalo album uses one grouped send and rejects incomplete provider results", async () => {
  const root = await mkdtemp(join(tmpdir(), "ui-g3-album-"));
  try {
    const path = join(root, "opaque");
    const bytes = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/a9sAAAAASUVORK5CYII=",
      "base64",
    );
    await writeFile(path, bytes);
    let calls = 0;
    const files = [1, 2].map((i) => ({
      path,
      name: `sample-${i}.png`,
      kind: "image",
      size: bytes.length,
    }));
    const api = {
      sendMessage: async (value) => {
        calls++;
        assert.equal(value.attachments.length, 2);
        assert.ok(
          value.attachments.every(
            (a) => a.metadata.width === 1 && a.metadata.height === 1,
          ),
        );
        return { attachment: [{ msgId: "a" }, { msgId: "b" }] };
      },
    };
    const signal = new AbortController().signal;
    const result = await executeZaloOperation(
      api,
      { ...base, operation: "album", files },
      null,
      signal,
    );
    assert.equal(result.state, "accepted");
    assert.equal(calls, 1);
    const incomplete = await executeZaloOperation(
      { sendMessage: async () => ({ attachment: [{ msgId: "a" }] }) },
      { ...base, operation: "album", files },
      null,
      signal,
    );
    assert.equal(incomplete.state, "unknown");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test("media validates every redirect, credentials, scheme, suffix and size", async () => {
  for (const url of [
    "http://a.zdn.vn/a",
    "https://zdn.vn.evil.org/a",
    "https://user@a.zdn.vn/a",
    "https://a.zdn.vn:444/a",
    "file:///test",
  ])
    assert.throws(() => mediaURL(url, "zalo"));
  assert.equal(
    mediaURL("https://a.zdn.vn/test", "zalo"),
    "https://a.zdn.vn/test",
  );
  await assert.rejects(
    fetchMedia(
      "https://a.zdn.vn/test",
      "zalo",
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: "https://evil.org/private" },
        }),
    ),
    /HOST/,
  );
  await assert.rejects(
    fetchMedia(
      "https://a.zdn.vn/test",
      "zalo",
      async () =>
        new Response("x", {
          headers: { "content-length": String(MAX_MEDIA_BYTES + 1) },
        }),
    ),
    /REJECTED/,
  );
  await assert.rejects(
    fetchMedia(
      "https://a.zdn.vn/test",
      "zalo",
      async () => new Response(Buffer.alloc(MAX_MEDIA_BYTES + 1)),
    ),
    /LARGE/,
  );
  const controller = new AbortController();
  controller.abort();
  await assert.rejects(
    fetchMedia(
      "https://a.zdn.vn/test",
      "zalo",
      async () => new Response("x"),
      controller.signal,
    ),
  );
});
test("download writer refuses overwrite and preserves verified bytes", async () => {
  const root = await mkdtemp(join(tmpdir(), "ui-g3-"));
  try {
    const path = join(root, "opaque");
    await writeDownloaded(path, Buffer.from("test"));
    await assert.rejects(writeDownloaded(path, Buffer.from("changed")));
    assert.equal(await readFile(path, "utf8"), "test");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
const base = {
  id: "b6d058ee-71c5-42b4-af23-400793b74410",
  threadId: "123",
  threadKind: "user",
  body: "Test",
};
test("Zalo distinguishes pre-dispatch failure, uncertain mutation and unsupported edit", async () => {
  const signal = new AbortController().signal;
  const missing = await executeZaloOperation(
    {},
    { ...base, operation: "reply", context: {} },
    null,
    signal,
  );
  assert.equal(missing.state, "failed");
  assert.equal(missing.errorCode, "context_missing");
  let sent = 0;
  const uncertain = await executeZaloOperation(
    {
      sendMessage: async () => {
        sent++;
        throw Error("private provider detail");
      },
    },
    { ...base, operation: "reply", context: { quote: { cliMsgId: "1" } } },
    null,
    signal,
  );
  assert.equal(sent, 1);
  assert.equal(uncertain.state, "unknown");
  assert.ok(!JSON.stringify(uncertain).includes("private"));
  const edit = await executeZaloOperation(
    {},
    { ...base, operation: "edit" },
    null,
    signal,
  );
  assert.equal(edit.errorCode, "unsupported");
});
test("Zalo media sends Buffer with original filename, never opaque cache extension", async () => {
  const root = await mkdtemp(join(tmpdir(), "ui-g3-"));
  try {
    const path = join(root, "opaque-uuid");
    await writeFile(path, "Hello");
    let count = 0;
    const api = {
      sendMessage: async (value, thread, type) => {
        count++;
        assert.equal(thread, "123");
        assert.equal(type, 0);
        assert.equal(value.attachments[0].filename, "test.txt");
        assert.equal(value.attachments[0].data.toString(), "Hello");
        return { message: { msgId: "provider-1" } };
      },
    };
    const result = await executeZaloOperation(
      api,
      {
        ...base,
        operation: "media",
        file: { path, name: "test.txt", kind: "file", size: 5 },
      },
      null,
      new AbortController().signal,
    );
    assert.equal(count, 1);
    assert.equal(result.state, "accepted");
    assert.equal(result.providerId, "provider-1");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("rich Zalo separates private transport, resolves replies and emits reaction removal", () => {
  const row = richZaloMessage({
    threadId: "123",
    type: 0,
    isSelf: false,
    data: {
      msgId: "m1",
      cliMsgId: "c1",
      ts: "1793668200000",
      msgType: "chat.photo",
      content: { href: "https://a.zdn.vn/image", title: "photo.png" },
      quote: { globalMsgId: "old" },
    },
  });
  assert.equal(row.replySource, "old");
  assert.equal(row.attachments[0].descriptor.url, "https://a.zdn.vn/image");
  assert.ok(!JSON.stringify(row.message).includes("https://"));
  const patches = zaloPatches(
    {
      threadId: "123",
      isGroup: false,
      isSelf: true,
      data: {
        ts: "1793668200000",
        uidFrom: "me",
        content: { rIcon: "", rMsg: [{ gMsgID: "m1" }] },
      },
    },
    "reaction",
  );
  assert.equal(patches[0].body, "");
  assert.equal(patches[0].mine, true);
});

test("Zalo preserves GIF bytes and extension for animated uploads and recognizes incoming GIFs", async () => {
  const root = await mkdtemp(join(tmpdir(), "ui-g3-gif-"));
  try {
    const path = join(root, "opaque-cache-id");
    const bytes = Buffer.from(
      "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
      "base64",
    );
    await writeFile(path, bytes);
    const api = {
      sendMessage: async (value) => {
        const file = value.attachments[0];
        assert.equal(file.filename, "GIPHY.gif");
        assert.deepEqual(file.data, bytes);
        assert.equal(file.metadata.width, 1);
        assert.equal(file.metadata.height, 1);
        return { attachment: [{ msgId: "gif-provider-id" }] };
      },
    };
    const result = await executeZaloOperation(
      api,
      {
        ...base,
        operation: "media",
        file: {
          path,
          name: "GIPHY.gif",
          mime: "image/gif",
          kind: "image",
          size: bytes.length,
        },
      },
      null,
      new AbortController().signal,
    );
    assert.equal(result.state, "accepted");
    assert.equal(result.providerId, "gif-provider-id");
    const row = richZaloMessage({
      threadId: "123",
      type: 0,
      isSelf: false,
      data: {
        msgId: "gif-incoming",
        cliMsgId: "gif-client",
        ts: "1793668200000",
        msgType: "chat.gif",
        content: { href: "https://a.zdn.vn/test.gif", title: "animation.gif" },
      },
    });
    assert.equal(row.message.contentType, "image");
    assert.equal(row.attachments[0].kind, "image");
    assert.equal(
      row.attachments[0].descriptor.url,
      "https://a.zdn.vn/test.gif",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
