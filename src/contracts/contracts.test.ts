import { describe, it, expect } from "vitest";
import { SnapshotSchema, DiagnosticsSchema, ConnectionSchema } from "./index";
describe("public IPC contract", () => {
  it("rejects unknown versions and credentials on public DTOs", () => {
    const base = {
      version: 1,
      schemaVersion: 1,
      conversations: [],
      storageMode: "sqlite_plaintext_dpapi_secrets",
      fixtureCount: 0,
    };
    expect(SnapshotSchema.safeParse(base).success).toBe(true);
    expect(SnapshotSchema.safeParse({ ...base, version: 2 }).success).toBe(
      false,
    );
    expect(
      SnapshotSchema.safeParse({ ...base, cookies: "private" }).success,
    ).toBe(false);
  });
  it("does not present a fixture as a live connection", () => {
    expect(
      DiagnosticsSchema.safeParse({
        version: 1,
        fixture: true,
        heartbeat: true,
        checkpoint: true,
        vaultLargeBlob: true,
        shutdown: true,
        providerConnected: true,
      }).success,
    ).toBe(false);
  });
});

it("connection DTO exposes QR/status without private session payloads", () => {
  const state = {
    version: 2,
    platform: "zalo",
    phase: "idle",
    qr: null,
    displayName: null,
    received: 0,
    hasSession: false,
    errorCode: null,
  };
  expect(ConnectionSchema.safeParse(state).success).toBe(true);
  expect(
    ConnectionSchema.safeParse({ ...state, payload: { cookie: "secret" } })
      .success,
  ).toBe(false);
  expect(
    ConnectionSchema.safeParse({
      ...state,
      qr: "https://unexpected.invalid/qr",
    }).success,
  ).toBe(false);
});
