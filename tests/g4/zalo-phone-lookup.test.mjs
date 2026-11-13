import assert from "node:assert/strict";
import test from "node:test";
import { lookupPhone } from "../../connectors/zalo/phone-lookup.mjs";

const phone = "84912345678";
const signal = new AbortController().signal;

test("lookup maps a string UID and exposes only safe profile fields", async () => {
  const result = await lookupPhone(
    {
      async findUser(value) {
        assert.equal(value, phone);
        return {
          uid: "12345678901234567890",
          display_name: " ",
          zalo_name: " Synthetic ",
          avatar: "https://a.zdn.vn/avatar.jpg",
          phoneNumber: phone,
          isFr: 1,
        };
      },
    },
    phone,
    signal,
  );
  assert.deepEqual(result, {
    status: "found",
    sourceId: "12345678901234567890",
    name: "Synthetic",
    avatarAvailable: true,
  });
});

test("ambiguous 216, invalid UID and empty results stay unavailable", async () => {
  for (const profile of [null, { uid: 123 }, { uid: "0" }]) {
    assert.deepEqual(
      await lookupPhone({ findUser: async () => profile }, phone, signal),
      { status: "unavailable" },
    );
  }
  for (const [error, status] of [
    [{ name: "ZcaApiError", code: 216 }, "unavailable"],
    [
      { name: "ZcaApiError", message: "Request failed with status code 403" },
      "unavailable",
    ],
    [
      { name: "ZcaApiError", message: "Request failed with status code 401" },
      "session_expired",
    ],
    [
      { name: "ZcaApiError", message: "Request failed with status code 429" },
      "rate_limited",
    ],
  ]) {
    const api = {
      async findUser() {
        throw error;
      },
    };
    assert.deepEqual(await lookupPhone(api, phone, signal), { status });
  }
});
