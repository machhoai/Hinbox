import assert from "node:assert/strict";
import test from "node:test";
import {
  fillGroupMemberNames,
  zaloGroupMembers,
} from "../../connectors/zalo/group-members.mjs";

test("uses a complete declared roster even when only some names are included", () => {
  const source = {
    totalMember: 2,
    hasMoreMember: 0,
    memberIds: ["11", "22"],
    currentMems: [{ id: "11", zaloName: "Tên gốc" }],
  };
  assert.deepEqual(zaloGroupMembers("123", source), {
    threadId: "123",
    complete: true,
    totalMember: 2,
    members: [
      { sourceId: "11", name: "Tên gốc" },
      { sourceId: "22", name: "" },
    ],
  });
  for (const invalid of [
    { hasMoreMember: 1 },
    { totalMember: 3 },
    { memberIds: ["11", "11"] },
    { memberIds: ["22", "33"] },
  ]) {
    assert.deepEqual(zaloGroupMembers("123", { ...source, ...invalid }), {
      threadId: "123",
      complete: false,
      totalMember: invalid.totalMember ?? 2,
      members: [{ sourceId: "11", name: "Tên gốc" }],
    });
  }
});

test("loads versioned roster IDs and enriches only exact member profiles", async () => {
  const group = {
    totalMember: 3,
    hasMoreMember: 0,
    memberIds: [],
    currentMems: [],
    memVerList: ["11_0", "22_1", "33_1700000000000"],
  };
  const snapshot = zaloGroupMembers("123", group);
  assert.equal(snapshot.complete, true);
  await fillGroupMemberNames(
    {
      async getGroupMembersInfo(ids) {
        assert.deepEqual(ids, ["22", "33"]);
        return {
          profiles: {
            22: { id: "22", zaloName: "Hồ sơ", displayName: "Tên hiển thị" },
            33: { id: "99", zaloName: "Người khác" },
          },
        };
      },
    },
    [snapshot],
    (id) => (id === "11" ? "Đã lưu" : ""),
    new AbortController().signal,
  );
  assert.deepEqual(snapshot.members, [
    { sourceId: "11", name: "Đã lưu" },
    { sourceId: "22", name: "Hồ sơ" },
    { sourceId: "33", name: "" },
  ]);
  for (const memVerList of [
    ["11_0", "22_1", "33_wrong"],
    ["11_0", "11_1", "33_0"],
  ]) {
    assert.equal(
      zaloGroupMembers("123", { ...group, memVerList }).complete,
      false,
    );
  }
});
