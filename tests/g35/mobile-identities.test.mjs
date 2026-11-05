import test from "node:test";
import assert from "node:assert/strict";
import { validateNoisedBatch } from "../../connectors/zalo/mobile-identities.mjs";
test("identity maps preserve exact server ID order without matching names", () => {
  assert.deepEqual(
    validateNoisedBatch(
      ["12", "34"],
      ["900000000000000001", "900000000000000002"],
    ),
    { 12: "900000000000000001", 34: "900000000000000002" },
  );
});
test("partial, zero, nonnumeric and colliding responses never shift or merge identities", () => {
  for (const values of [
    ["100"],
    ["100", "100"],
    ["0", "100"],
    ["bad", "100"],
    null,
  ])
    assert.throws(() => validateNoisedBatch(["12", "34"], values));
});
