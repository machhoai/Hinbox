import { test } from "node:test";
import assert from "node:assert/strict";
import { avatarBytes } from "../../connectors/zalo/avatars.mjs";

test("Zalo resolves sender and group pictures by source ID, never by their names", async () => {
  const calls = [];
  const api = {
    getUserInfo: async (id) => {
      calls.push(["user", id]);
      return {
        changed_profiles: {
          [id]: { avatar: "https://avatar.zdn.vn/avatar.png" },
        },
      };
    },
    getGroupInfo: async (id) => {
      calls.push(["group", id]);
      return {
        gridInfoMap: { [id]: { fullAvt: "https://avatar.zdn.vn/group.png" } },
      };
    },
  };
  const fetcher = async (url) => {
    calls.push(["download", url]);
    return new Response(new Uint8Array([1, 2, 3]));
  };
  assert.deepEqual(
    await avatarBytes(api, "123", "user", fetcher),
    Buffer.from([1, 2, 3]),
  );
  assert.deepEqual(
    await avatarBytes(api, "123", "group", fetcher),
    Buffer.from([1, 2, 3]),
  );
  assert.deepEqual(
    calls.filter((c) => c[0] !== "download"),
    [
      ["user", "123"],
      ["group", "123"],
    ],
  );
  assert.equal(await avatarBytes(api, "Same Name", "user", fetcher), null);
  assert.equal(
    await avatarBytes(
      { getUserInfo: async () => ({ changed_profiles: {} }) },
      "123",
      "user",
      fetcher,
    ),
    null,
  );
});

test("avatar downloads reject oversized responses and redirects outside the provider", async () => {
  const api = {
    getUserInfo: async () => ({
      changed_profiles: { 123: { avatar: "https://avatar.zdn.vn/photo" } },
    }),
  };
  await assert.rejects(
    avatarBytes(
      api,
      "123",
      "user",
      async () =>
        new Response("large", { headers: { "content-length": "2097153" } }),
    ),
    (error) => error.avatarCode === "download_failed",
  );
  await assert.rejects(
    avatarBytes(
      api,
      "123",
      "user",
      async () =>
        new Response(null, {
          status: 302,
          headers: { location: "http://127.0.0.1/photo" },
        }),
    ),
    (error) => error.avatarCode === "download_failed",
  );
});

test("tries a backup group picture and upgrades only trusted legacy avatar URLs", async () => {
  const urls = [];
  const api = {
    getGroupInfo: async () => ({
      gridInfoMap: {
        123: {
          avt: "http://avatar.zdn.vn/old",
          fullAvt: "https://avatar.zdn.vn/full",
        },
      },
    }),
  };
  const bytes = await avatarBytes(api, "123", "group", async (url) => {
    urls.push(url);
    return url.endsWith("/old")
      ? new Response(null, { status: 404 })
      : new Response(new Uint8Array([1, 2, 3]));
  });
  assert.deepEqual(bytes, Buffer.from([1, 2, 3]));
  assert.deepEqual(urls, [
    "https://avatar.zdn.vn/old",
    "https://avatar.zdn.vn/full",
  ]);
});

test("uses unchanged profile metadata and distinguishes no photo from failed metadata", async () => {
  const states = [];
  const data = await avatarBytes(
    {
      getUserInfo: async () => ({
        unchanged_profiles: {
          123: { avatar: "https://avatar.zdn.vn/current" },
        },
      }),
    },
    "123",
    "user",
    async () => new Response(new Uint8Array([1])),
    (s) => states.push(s),
  );
  assert.equal(data.length, 1);
  await avatarBytes(
    {
      getUserInfo: async () => ({ changed_profiles: { 123: { avatar: "" } } }),
    },
    "123",
    "user",
    undefined,
    (s) => states.push(s),
  );
  assert.deepEqual(states.at(-1), { clear: true, code: "no_photo" });
  await assert.rejects(
    avatarBytes(
      {
        getUserInfo: async () => {
          throw Error("provider private details");
        },
      },
      "123",
      "user",
    ),
    (e) => e.avatarCode === "metadata_failed" && !e.message.includes("private"),
  );
});
