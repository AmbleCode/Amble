import { describe, expect, it, vi } from "vitest";
import { createManagedVoiceSync } from "./managed-voice.js";
import type { ManagedVoiceLease } from "@getpaseo/protocol/managed-voice";

const now = Date.parse("2026-09-14T12:00:00Z");
const hostId = "10000000-0000-4000-8000-000000000001";
function lease(id = "20000000-0000-4000-8000-000000000001"): ManagedVoiceLease {
  return {
    hostId,
    leaseId: id,
    token: "lv1_" + "a".repeat(64),
    tier: "free",
    remainingMs: 300000,
    allowed: true,
    maxAudioMs: 120000,
    expiresAt: new Date(now + 90000).toISOString(),
    resetAt: "2026-09-15T00:00:00Z",
  };
}
function fixture() {
  let clock = now;
  let steady = 0;
  const account = new AbortController();
  const auth = {
    userId: "owner",
    generation: 1,
    hostId,
    accessToken: "private-account-token",
    signal: account.signal,
    expiresAt: now + 3600000,
  };
  const events: string[] = [];
  const deps = {
    authorization: () => auth,
    admit: vi.fn(async () => {
      events.push("admit");
    }),
    issue: vi.fn(async () => {
      events.push("issue");
      return lease();
    }),
    revoke: vi.fn(async () => {}),
    localRequest: vi.fn(async (route: string, _body: unknown, _signal: AbortSignal) => {
      events.push(route);
      const { token: _token, leaseId: _id, hostId: _host, ...usage } = lease();
      return { version: 1, usage, code: "ready" };
    }),
    now: () => clock,
    monotonic: () => steady,
  };
  return {
    sync: createManagedVoiceSync(deps),
    deps,
    events,
    account,
    auth,
    advance: (ms: number, elapsed = ms) => {
      clock += ms;
      steady += elapsed;
    },
  };
}
describe("Main voice credential sync", () => {
  it("a forward wall-clock jump alone cannot skip cloud revocation", async () => {
    const { sync, deps, advance } = fixture();
    await sync.sync();
    advance(90_001, 1);
    await sync.retire();
    expect(deps.revoke).toHaveBeenCalledTimes(1);
    await sync.close();
  });
  it("clears expired predecessors locally while still revoking live credentials on retirement", async () => {
    const { sync, deps, advance } = fixture();
    await sync.sync();
    advance(90_000);
    const successor = {
      ...lease("20000000-0000-4000-8000-000000000002"),
      expiresAt: new Date(now + 180_000).toISOString(),
    };
    deps.issue.mockResolvedValueOnce(successor);
    await sync.sync();
    expect(deps.localRequest).toHaveBeenCalledWith(
      "/clear",
      { leaseId: lease().leaseId },
      expect.any(AbortSignal),
    );
    expect(deps.revoke).not.toHaveBeenCalled();
    await sync.retire();
    expect(deps.revoke).toHaveBeenCalledTimes(1);
    expect(deps.revoke).toHaveBeenCalledWith(
      successor.leaseId,
      "private-account-token",
      expect.any(AbortSignal),
    );
    await sync.close();
  });
  it("renews exact host admission before issuing and only delivers scoped credentials", async () => {
    const { sync, deps, events } = fixture();
    await sync.sync();
    expect(events).toEqual(["admit", "issue", "/install"]);
    expect(deps.issue).toHaveBeenCalledWith(
      hostId,
      "private-account-token",
      expect.any(AbortSignal),
    );
    expect(JSON.stringify(deps.localRequest.mock.calls)).not.toContain("private-account-token");
    expect(sync.nextRefreshDelayMs()).toBe(45000);
    await sync.sync();
    expect(deps.issue).toHaveBeenCalledTimes(1);
    await sync.close();
  });
  it("coalesces concurrent refreshes", async () => {
    const { sync, deps } = fixture();
    let release!: () => void;
    deps.admit.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    const first = sync.sync();
    const second = sync.sync(true);
    expect(first).toBe(second);
    release();
    await first;
    expect(deps.issue).toHaveBeenCalledTimes(1);
    await sync.close();
  });
  it("clears and revokes a lease that arrives after account retirement", async () => {
    const { sync, deps, account } = fixture();
    let release!: (value: ManagedVoiceLease) => void;
    deps.issue.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    );
    const work = sync.sync();
    await vi.waitFor(() => expect(deps.issue).toHaveBeenCalled());
    account.abort();
    release(lease());
    await work;
    expect(deps.localRequest).not.toHaveBeenCalledWith(
      "/install",
      expect.anything(),
      expect.anything(),
    );
    expect(deps.localRequest).toHaveBeenCalledWith(
      "/clear",
      { leaseId: lease().leaseId },
      expect.any(AbortSignal),
    );
    expect(deps.revoke).toHaveBeenCalledWith(
      lease().leaseId,
      "private-account-token",
      expect.any(AbortSignal),
    );
    await sync.close();
  });
  it("keeps an unexpired predecessor during renewal, then revokes both on sign-out", async () => {
    const { sync, deps } = fixture();
    await sync.sync();
    deps.issue.mockResolvedValueOnce(lease("20000000-0000-4000-8000-000000000002"));
    await sync.sync(true);
    expect(deps.revoke).not.toHaveBeenCalled();
    const installs = deps.localRequest.mock.calls.filter(([route]) => route === "/install");
    expect((installs[0]![1] as { ownerId: string }).ownerId).toBe(
      (installs[1]![1] as { ownerId: string }).ownerId,
    );
    await sync.retire();
    expect(deps.revoke).toHaveBeenCalledTimes(2);
    await sync.close();
  });
});
