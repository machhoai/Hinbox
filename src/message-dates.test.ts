import { expect, it } from "vitest";
import { messageDay, messageDateLabel } from "./message-dates";

it("labels today, yesterday and older dates by the user's calendar day", () => {
  const now = Date.parse("2026-11-05T00:01:00+07:00");
  expect(messageDateLabel(now, now)).toBe("Hôm nay");
  expect(messageDateLabel(Date.parse("2026-11-04T23:59:00+07:00"), now)).toBe(
    "Hôm qua",
  );
  expect(messageDateLabel(Date.parse("2026-11-03T23:59:00+07:00"), now)).toBe(
    "03/11/2026",
  );
  expect(messageDay(Date.parse("2026-11-04T17:00:00Z"))).toBe("2026-11-05");
});
it("handles year changes without relying on elapsed hours", () => {
  const now = Date.parse("2027-01-01T23:59:00+07:00");
  expect(messageDateLabel(Date.parse("2026-12-31T00:01:00+07:00"), now)).toBe(
    "Hôm qua",
  );
});
