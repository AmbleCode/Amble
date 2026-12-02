import { describe, expect, it, vi } from "vitest";
import { createManagedAiAuthorizationSync } from "./managed-ai.js";
import type { HostBindingAuthorization } from "./host-binding.js";

const now = Date.parse("2026-09-17T12:00:00Z");
const user = "11111111-1111-4111-8111-111111111111";
const host = "22222222-2222-4222-8222-222222222222";

function fixture(
  overrides: {
    auth?: (HostBindingAuthorization & { hostId: string }) | null;
    now?: () => number;
  } = {},
) {
  const account = new AbortController();
  const auth: HostBindingAuthorization & { hostId: string } = {
    userId: user,
    generation: 1,
    accessToken: "jwt." + "a".repeat(64) + ".signature",
    hostId: host,
    signal: account.signal,
    expiresAt: now + 3_600_000,
  };
  const calls: { route: string; body: unknown }[] = [];
  const deps = {
    authorization: () => (overrides.auth === undefined ? auth : overrides.auth),
    localRequest: vi.fn(async (route: string, body: unknown, _signal: AbortSignal) => {
      calls.push({ route, body });
      return { installed: route === "/install" };
    }),
    now: overrides.now ?? (() => now),
  };
  return { sync: createManagedAiAuthorizationSync(deps), deps, calls, account, auth };
}

describe("Main managed-AI authorization sync", () => {
  it("installs the account bearer, subject and host UUID with a session-bounded TTL", async () => {
    const { sync, calls } = fixture();
    await sync.sync();
    expect(calls).toEqual([
      {
        route: "/install",
        body: {
          token: "jwt." + "a".repeat(64) + ".signature",
          subject: user,
          hostId: host,
          ttlMs: 3_600_000,
        },
      },
    ]);
    // Renews at half the installed lifetime, before the daemon's authorization lapses.
    expect(sync.nextRefreshDelayMs()).toBe(1_800_000);
    await sync.close();
  });

  it("does not re-install an unchanged live token before the refresh window", async () => {
    const { sync, deps } = fixture();
    await sync.sync();
    await sync.sync();
    expect(deps.localRequest).toHaveBeenCalledTimes(1);
    await sync.close();
  });

  it("re-installs after the refresh window instead of staying coalesced", async () => {
    let current = now;
    const { sync, deps } = fixture({ now: () => current });
    await sync.sync();
    expect(deps.localRequest).toHaveBeenCalledTimes(1);
    current = now + 1_800_000;
    await sync.sync();
    expect(deps.localRequest).toHaveBeenCalledTimes(2);
    await sync.close();
  });

  it("clears the daemon authorization on retire and close", async () => {
    const retireFixture = fixture();
    await retireFixture.sync.sync();
    await retireFixture.sync.retire();
    expect(retireFixture.calls.at(-1)).toEqual({ route: "/clear", body: {} });

    const closeFixture = fixture();
    await closeFixture.sync.sync();
    await closeFixture.sync.close();
    expect(closeFixture.calls.at(-1)).toEqual({ route: "/clear", body: {} });
  });

  it("clears rather than installs when there is no live account session", async () => {
    const { sync, deps, calls } = fixture({ auth: null });
    await sync.sync();
    expect(deps.localRequest).not.toHaveBeenCalled();
    expect(calls).toEqual([]);
    expect(sync.nextRefreshDelayMs()).toBe(Infinity);
    await sync.close();
  });
});
