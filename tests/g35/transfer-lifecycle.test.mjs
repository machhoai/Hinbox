import test from "node:test";
import assert from "node:assert/strict";
import { transferLifecycle } from "../../scripts/g35/transfer-lifecycle.mjs";
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
test("a phone error after descriptor does not abort a validated archive download", async () => {
  let failed = 0,
    warnings = 0;
  const state = transferLifecycle(
    () => failed++,
    () => warnings++,
    10,
  );
  assert.equal(state.announce(), true);
  state.phoneError(1);
  await wait(25);
  assert.equal(failed, 0);
  assert.equal(warnings, 1);
  state.close();
});
test("a descriptor arriving just after the phone error cancels the failure timer", async () => {
  let failed = 0;
  const state = transferLifecycle(
    () => failed++,
    () => {},
    15,
  );
  state.phoneError(1);
  state.announce();
  await wait(30);
  assert.equal(failed, 0);
  state.close();
});
test("errors without a descriptor fail and cancellation prevents stale work", async () => {
  let failed = 0;
  const state = transferLifecycle(
    () => failed++,
    () => {},
    5,
  );
  state.phoneError(1);
  await wait(20);
  assert.equal(failed, 1);
  assert.equal(state.announce(), false);
  const cancelled = transferLifecycle(
    () => failed++,
    () => {},
    5,
  );
  cancelled.phoneError(1);
  cancelled.close();
  await wait(20);
  assert.equal(failed, 1);
});
