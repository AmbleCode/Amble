import { expect, test, vi } from "vitest";
import type { ManagedVoiceLease } from "@getpaseo/protocol/managed-voice";
import { createHeadlessManagedVoiceSync } from "./headless-sync.js";

const NOW = Date.parse("2026-09-17T12:00:00Z");
const HOST = "11111111-1111-4111-8111-111111111111";
const LEASE_ID = "22222222-2222-4222-8222-222222222222";
const _TOKEN = "jwt." + "a".repeat(64) + ".signature";

function lease(overrides: Partial<ManagedVoiceLease> = {}): ManagedVoiceLease {
  return {
    tier: "pro",
    remainingMs: null,
    resetAt: new Date(NOW + 86_400_000).toISOString(),
    expiresAt: new Date(NOW + 90_000).toISOString(),
    maxAudioMs: 120_000,
    allowed: true,
    leaseId: LEASE_ID,
    hostId: HOST,
    token: "lv1_" + "ab".repeat(32),
    ...overrides,
  };
}

const capability = {
  version: 1 as const,
  usage: {
    tier: "pro" as const,
    remainingMs: null,
    resetAt: new Date(NOW + 86_400_000).toISOString(),
    expiresAt: new Date(NOW + 90_000).toISOString(),
    maxAudioMs: 120_000 as const,
    allowed: true,
  },
  code: "ready" as const,
};

function fixture() {
  let auth: { hostId: string; accessToken: string; expiresAt: number } | null = {
    hostId: HOST,
    accessToken: "jwt." + "a".repeat(64) + ".signature",
    expiresAt: NOW + 3_600_000,
  };
  const scheduled: { task: () => void; delay: number }[] = [];
  const runtime = {
    install: vi.fn(async () => capability),
    clear: vi.fn(),
  };
  const service = {
    issue: vi.fn(async () => lease()),
    revoke: vi.fn(async () => {}),
  };
  const sync = createHeadlessManagedVoiceSync({
    runtime,
    service,
    authorization: () => auth,
    now: () => NOW,
    random: () => 0,
    schedule: (task, delay) => {
      const entry = { task, delay };
      scheduled.push(entry);
      return () => {
        const index = scheduled.indexOf(entry);
        if (index >= 0) scheduled.splice(index, 1);
      };
    },
  });
  return {
    sync,
    runtime,
    service,
    scheduled,
    setAuth(value: typeof auth) {
      auth = value;
    },
  };
}

test("mints and installs the service lease for a signed-in host", async () => {
  const f = fixture();
  await f.sync.sync(true);
  expect(f.service.issue).toHaveBeenCalledWith(HOST, expect.any(String), expect.any(AbortSignal));
  expect(f.runtime.install).toHaveBeenCalledWith(
    { ownerId: expect.any(String), lease: expect.objectContaining({ hostId: HOST }) },
    expect.any(AbortSignal),
  );
  // Re-mints at 40% of the 90-second lease before the service lease lapses.
  expect(f.scheduled).toHaveLength(1);
  expect(f.scheduled[0]!.delay).toBe(36_000);
  await f.sync.close();
});

test("clears and revokes when the account session ends", async () => {
  const f = fixture();
  await f.sync.sync(true);
  f.setAuth(null);
  await f.sync.sync(true);
  expect(f.runtime.clear).toHaveBeenCalledWith(LEASE_ID);
  expect(f.service.revoke).toHaveBeenCalledWith(
    LEASE_ID,
    expect.any(String),
    expect.any(AbortSignal),
  );
  expect(f.scheduled).toHaveLength(1);
  expect(f.scheduled[0]!.delay).toBe(20_000);
  await f.sync.close();
});

test("releases the previous lease when the account session is replaced", async () => {
  const f = fixture();
  await f.sync.sync(true);
  f.setAuth({
    hostId: HOST,
    accessToken: "jwt." + "b".repeat(64) + ".signature",
    expiresAt: NOW + 3_600_000,
  });
  await f.sync.sync(true);
  expect(f.service.revoke).toHaveBeenCalledWith(
    LEASE_ID,
    expect.any(String),
    expect.any(AbortSignal),
  );
  expect(f.runtime.clear).toHaveBeenCalledWith(LEASE_ID);
  expect(f.runtime.install).toHaveBeenCalledTimes(2);
  await f.sync.close();
});

test("revokes a lease minted for a session that changed while minting", async () => {
  let resolveIssue!: (value: ManagedVoiceLease) => void;
  const f = fixture();
  f.service.issue.mockImplementation(
    () =>
      new Promise<ManagedVoiceLease>((resolve) => {
        resolveIssue = resolve;
      }),
  );
  const pending = f.sync.sync(true);
  await vi.waitFor(() => expect(resolveIssue).toBeDefined());
  f.setAuth({
    hostId: HOST,
    accessToken: "jwt." + "c".repeat(64) + ".signature",
    expiresAt: NOW + 3_600_000,
  });
  resolveIssue(lease());
  await pending;
  expect(f.runtime.install).not.toHaveBeenCalled();
  expect(f.service.revoke).toHaveBeenCalledWith(
    LEASE_ID,
    expect.any(String),
    expect.any(AbortSignal),
  );
  await f.sync.close();
});

test("backs off when issuance fails and never installs a partial lease", async () => {
  const f = fixture();
  f.service.issue.mockRejectedValue(new Error("VOICE_UNAVAILABLE"));
  await f.sync.sync(true);
  expect(f.runtime.install).not.toHaveBeenCalled();
  expect(f.scheduled).toHaveLength(1);
  expect(f.scheduled[0]!.delay).toBe(48_000);
  await f.sync.close();
});

test("close clears the installed lease and revokes it", async () => {
  const f = fixture();
  await f.sync.sync(true);
  await f.sync.close();
  expect(f.runtime.clear).toHaveBeenCalledWith(LEASE_ID);
  expect(f.service.revoke).toHaveBeenCalledWith(
    LEASE_ID,
    expect.any(String),
    expect.any(AbortSignal),
  );
  expect(f.scheduled).toHaveLength(0);
});
