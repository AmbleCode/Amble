import { afterEach, expect, test, vi } from "vitest";
import { createPreviewEntitlementSync } from "./preview-entitlement.js";
import { AuthClientError, createSupabaseAuthClient } from "../../../integrations/supabase/index.js";

const url = "https://abcdefghijklmnopqrst.supabase.co";
const auth = {
  hostId: "11111111-1111-4111-8111-111111111111",
  accessToken: "fixture-access-token",
};
const paid = () => ({
  tier: "premium",
  serverLimit: 1,
  expiresAt: new Date(Date.now() + 90_000).toISOString(),
  membershipExpiresAt: new Date(Date.now() + 300_000).toISOString(),
});
afterEach(() => vi.useRealTimers());
function fixture(fetcher: typeof fetch, authorization: () => typeof auth | null = () => auth) {
  const deliver = vi.fn(async () => {});
  const client = createSupabaseAuthClient(
    { projectUrl: url, publishableKey: "sb_publishable_fixture_public_key_1234" },
    { fetch: fetcher },
  );
  return { deliver, sync: createPreviewEntitlementSync({ client, authorization, deliver }) };
}
test("only verified host RPC result authorizes paid preview, without exposing token to host", async () => {
  const fetcher = vi.fn(async () => Response.json(paid()));
  const f = fixture(fetcher);
  await f.sync.sync();
  expect(fetcher).toHaveBeenCalledWith(
    url + "/rest/v1/rpc/amble_server_connection_v2",
    expect.objectContaining({
      body: JSON.stringify({ p_host_id: auth.hostId, p_action: "claim" }),
      headers: expect.objectContaining({ Authorization: "Bearer fixture-access-token" }),
    }),
  );
  expect(f.deliver).toHaveBeenCalledWith(expect.objectContaining({ tier: "premium" }));
  expect(JSON.stringify(f.deliver.mock.calls)).not.toContain(auth.accessToken);
  await f.sync.close();
});
test.each(["ai", "business"])(
  "a verified %s lease is delivered unchanged so the daemon resolves its tier",
  async (tier) => {
    const f = fixture(async () => Response.json({ ...paid(), tier }));
    await f.sync.sync();
    expect(f.deliver).toHaveBeenLastCalledWith(expect.objectContaining({ tier }));
    expect(JSON.stringify(f.deliver.mock.calls)).not.toContain(auth.accessToken);
    await f.sync.close();
  },
);
test.each([
  { tier: "premium" },
  { ...paid(), tier: "free" },
  { ...paid(), tier: "gold" },
  { ...paid(), tier: 7 },
  { ...paid(), membershipExpiresAt: null },
  { ...paid(), expiresAt: new Date(0).toISOString() },
])("malformed, Free, unknown or expired RPC result falls back to Free", async (value) => {
  const f = fixture(async () => Response.json(value));
  await f.sync.sync();
  expect(f.deliver).toHaveBeenLastCalledWith(null);
  await f.sync.close();
});
test("sign-out discards late paid response and clears the host", async () => {
  let current: typeof auth | null = auth;
  let finish!: (value: Response) => void;
  const f = fixture(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
    () => current,
  );
  const pending = f.sync.sync();
  await vi.waitFor(() => expect(finish).toBeDefined());
  current = null;
  await f.sync.sync();
  finish(Response.json(paid()));
  await pending;
  expect(f.deliver.mock.calls.every(([value]) => value === null)).toBe(true);
  await f.sync.close();
});
test("network failure without a verified lease cannot authorize paid access", async () => {
  const f = fixture(async () => {
    throw new Error("offline");
  });
  await f.sync.sync();
  expect(f.deliver).toHaveBeenLastCalledWith(null);
  await f.sync.close();
});

test.each([90_000, 20_000])(
  "transport failure preserves the same lease only until its original deadline (%s ms)",
  async (duration) => {
    vi.useFakeTimers();
    const started = Date.now();
    const lease = {
      ...paid(),
      membershipExpiresAt: new Date(started + duration).toISOString(),
    };
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json(lease));
    fetcher.mockRejectedValue(new Error("offline"));
    const f = fixture(fetcher);
    await f.sync.sync();
    const delivered = f.deliver.mock.calls[0]![0];
    vi.setSystemTime(started + duration / 2);
    await f.sync.sync(true);
    expect(f.deliver).toHaveBeenLastCalledWith(delivered);
    expect(f.sync.nextRefreshDelayMs()).toBeGreaterThanOrEqual(48_000);
    // The cloud retry deadline may be later, but it never extends the host's lease.
    vi.setSystemTime(started + duration);
    await f.sync.sync(true);
    expect(f.deliver).toHaveBeenLastCalledWith(null);
    await f.sync.close();
  },
);

test.each(["free", "malformed", "unauthorized", "invalid-json"])(
  "%s renewal clears previously valid paid access immediately",
  async (kind) => {
    const responses: Record<string, () => Response> = {
      free: () => Response.json({ tier: "free", serverLimit: 1 }),
      malformed: () => Response.json({ tier: "premium" }),
      unauthorized: () => Response.json({}, { status: 401 }),
      "invalid-json": () => new Response("{", { headers: { "content-type": "application/json" } }),
    };
    const response = responses[kind]!();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json(paid()))
      .mockResolvedValueOnce(response);
    const f = fixture(fetcher);
    await f.sync.sync();
    expect(f.deliver).toHaveBeenLastCalledWith(expect.objectContaining({ tier: "premium" }));
    await f.sync.sync(true);
    expect(f.deliver).toHaveBeenLastCalledWith(null);
    fetcher.mockRejectedValue(new Error("offline"));
    await f.sync.sync(true);
    expect(f.deliver).toHaveBeenLastCalledWith(null);
    await f.sync.close();
  },
);

test("an account change clears a paid lease while the new account's RPC is pending", async () => {
  let current: typeof auth | null = auth;
  let reject!: (error: Error) => void;
  const fetcher = vi
    .fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json(paid()))
    .mockImplementationOnce(
      () =>
        new Promise((_, fail) => {
          reject = fail;
        }),
    );
  const f = fixture(fetcher, () => current);
  await f.sync.sync();
  current = { ...auth, accessToken: "new-account-token" };
  const pending = f.sync.sync();
  await vi.waitFor(() => expect(f.deliver).toHaveBeenLastCalledWith(null));
  reject(new Error("offline"));
  await pending;
  expect(f.deliver).toHaveBeenLastCalledWith(null);
  await f.sync.close();
});

test.each([0, 1])(
  "a signed-in Free host renews inside the server-declared connection lease (%s)",
  async (random) => {
    vi.useFakeTimers();
    const claimHost = vi.fn(async () => ({ ...paid(), tier: "free" }));
    const sync = createPreviewEntitlementSync({
      client: { claimHost },
      authorization: () => auth,
      deliver: vi.fn(async () => {}),
      random: () => random,
    });
    await sync.sync();
    // This previous-service reply declares 90 seconds; renewal follows half to
    // seventy percent of that, so it never outlives the row.
    const delay = 45_000 + 18_000 * random;
    expect(sync.nextRefreshDelayMs()).toBe(delay);
    expect(delay).toBeLessThan(90_000);
    await vi.advanceTimersByTimeAsync(delay - 1);
    await sync.sync();
    expect(claimHost).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(1);
    await sync.sync();
    expect(claimHost).toHaveBeenCalledTimes(2);
    await sync.close();
  },
);

test.each([0, 1])(
  "a ten-minute Free lease renews at half life instead of every 45-70 seconds (%s)",
  async (random) => {
    vi.useFakeTimers();
    const started = Date.now();
    const claimHost = vi.fn(async () => ({
      tier: "free",
      serverLimit: 1,
      expiresAt: new Date(started + 600_000).toISOString(),
    }));
    const sync = createPreviewEntitlementSync({
      client: { claimHost },
      authorization: () => auth,
      deliver: vi.fn(async () => {}),
      random: () => random,
    });
    await sync.sync();
    expect(sync.nextRefreshDelayMs()).toBe(300_000 + 120_000 * random);
    await sync.close();
  },
);

test.each([0, 1])(
  "a signed-out client has no connection to keep alive and polls slowly (%s)",
  async (random) => {
    vi.useFakeTimers();
    const claimHost = vi.fn();
    const sync = createPreviewEntitlementSync({
      client: { claimHost },
      authorization: () => null,
      deliver: vi.fn(async () => {}),
      random: () => random,
    });
    await sync.sync();
    expect(claimHost).not.toHaveBeenCalled();
    expect(sync.nextRefreshDelayMs()).toBe((5 + 5 * random) * 60_000);
    await sync.close();
  },
);

test("an expired paid membership rechecks a healthy Free response without extending its lease", async () => {
  vi.useFakeTimers();
  const started = Date.now();
  const deliver = vi.fn(async () => {});
  const claimHost = vi
    .fn()
    .mockResolvedValueOnce({
      ...paid(),
      membershipExpiresAt: new Date(started + 20_000).toISOString(),
    })
    .mockResolvedValueOnce({ tier: "free", serverLimit: 1 })
    .mockImplementation(async () => paid());
  const sync = createPreviewEntitlementSync({
    client: { claimHost },
    authorization: () => auth,
    deliver,
    random: () => 0,
  });
  await sync.sync();
  vi.setSystemTime(started + 20_000);
  await sync.sync();
  expect(deliver).toHaveBeenLastCalledWith(null);
  expect(sync.nextRefreshDelayMs()).toBe(1_000);
  await vi.advanceTimersByTimeAsync(999);
  await sync.sync();
  expect(claimHost).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(1);
  await sync.sync();
  expect(claimHost).toHaveBeenCalledTimes(3);
  expect(deliver).toHaveBeenLastCalledWith(expect.objectContaining({ tier: "premium" }));
  await sync.close();
});

test("renewal recovery ends at a fixed deadline even when Free replies keep arriving", async () => {
  vi.useFakeTimers();
  const started = Date.now();
  const deliver = vi.fn(async () => {});
  const claimHost = vi
    .fn()
    .mockResolvedValue({ tier: "free", serverLimit: 1 })
    .mockResolvedValueOnce({
      ...paid(),
      membershipExpiresAt: new Date(started + 20_000).toISOString(),
    });
  const sync = createPreviewEntitlementSync({
    client: { claimHost },
    authorization: () => auth,
    deliver,
    random: () => 1,
  });
  await sync.sync();
  vi.setSystemTime(started + 20_000);
  await sync.sync(true);
  expect(sync.nextRefreshDelayMs()).toBe(3_000);
  vi.setSystemTime(started + 139_000);
  await sync.sync(true);
  expect(sync.nextRefreshDelayMs()).toBe(1_000);
  vi.setSystemTime(started + 140_000);
  await sync.sync(true);
  expect(sync.nextRefreshDelayMs()).toBe(70_000);
  expect(deliver.mock.calls.slice(1).every(([lease]) => lease === null)).toBe(true);
  await sync.close();
});

test("Free before the verified membership ends retires its later recovery window", async () => {
  vi.useFakeTimers();
  const started = Date.now();
  const deliver = vi.fn(async () => {});
  const claimHost = vi
    .fn()
    .mockResolvedValue({ tier: "free", serverLimit: 1 })
    .mockResolvedValueOnce({
      ...paid(),
      membershipExpiresAt: new Date(started + 20_000).toISOString(),
    });
  const sync = createPreviewEntitlementSync({
    client: { claimHost },
    authorization: () => auth,
    deliver,
    random: () => 0,
  });
  await sync.sync();
  vi.setSystemTime(started + 10_000);
  await sync.sync(true);
  expect(deliver).toHaveBeenLastCalledWith(null);
  expect(sync.nextRefreshDelayMs()).toBe(45_000);
  vi.setSystemTime(started + 20_000);
  await sync.sync(true);
  expect(sync.nextRefreshDelayMs()).toBe(45_000);
  await sync.close();
});

test.each(["host", "token", "sign-out"])(
  "renewal recheck context retires on %s change",
  async (change) => {
    vi.useFakeTimers();
    const started = Date.now();
    let current: typeof auth | null = auth;
    const claimHost = vi
      .fn()
      .mockResolvedValue({ tier: "free", serverLimit: 1 })
      .mockResolvedValueOnce({
        ...paid(),
        membershipExpiresAt: new Date(started + 20_000).toISOString(),
      });
    const sync = createPreviewEntitlementSync({
      client: { claimHost },
      authorization: () => current,
      deliver: vi.fn(async () => {}),
      random: () => 0,
    });
    await sync.sync();
    vi.setSystemTime(started + 20_000);
    await sync.sync();
    expect(sync.nextRefreshDelayMs()).toBe(1_000);
    if (change === "sign-out") current = null;
    else if (change === "token") current = { ...auth, accessToken: "another-scope-token" };
    else current = { ...auth, hostId: "22222222-2222-4222-8222-222222222222" };
    await sync.sync();
    expect(sync.nextRefreshDelayMs()).toBe(current ? 45_000 : 300_000);
    await sync.close();
  },
);

test.each(["unauthorized", "malformed"])(
  "expired membership never fast-retries a %s refusal",
  async (kind) => {
    vi.useFakeTimers();
    const started = Date.now();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        Response.json({ ...paid(), membershipExpiresAt: new Date(started + 20_000).toISOString() }),
      )
      .mockResolvedValueOnce(
        kind === "unauthorized"
          ? Response.json({}, { status: 401 })
          : Response.json({ tier: "premium" }),
      )
      .mockResolvedValueOnce(Response.json({ tier: "free", serverLimit: 1 }));
    const f = fixture(fetcher);
    await f.sync.sync();
    vi.setSystemTime(started + 20_000);
    await f.sync.sync();
    expect(f.deliver).toHaveBeenLastCalledWith(null);
    expect(f.sync.nextRefreshDelayMs()).toBeGreaterThanOrEqual(48_000);
    await f.sync.sync(true);
    expect(f.deliver).toHaveBeenLastCalledWith(null);
    expect(f.sync.nextRefreshDelayMs()).toBeGreaterThanOrEqual(45_000);
    await f.sync.close();
  },
);

test("paid renewal is staggered before the existing lease or membership expires", async () => {
  vi.useFakeTimers();
  const deliver = vi.fn(async () => {});
  const sync = createPreviewEntitlementSync({
    client: { claimHost: async () => paid() },
    authorization: () => auth,
    deliver,
    random: () => 0,
  });
  await sync.sync();
  expect(sync.nextRefreshDelayMs()).toBe(45_000);
  expect(deliver).toHaveBeenLastCalledWith(
    expect.objectContaining({ expiresAt: paid().expiresAt }),
  );
  await sync.close();
  const shortMembership = createPreviewEntitlementSync({
    client: {
      claimHost: async () => ({
        ...paid(),
        membershipExpiresAt: new Date(Date.now() + 20_000).toISOString(),
      }),
    },
    authorization: () => auth,
    deliver,
    random: () => 1,
  });
  await shortMembership.sync();
  expect(shortMembership.nextRefreshDelayMs()).toBe(14_000);
  await shortMembership.close();
});

test("concurrent sync requests share one RPC instead of aborting and restarting it", async () => {
  let finish!: (response: Response) => void;
  const fetcher = vi.fn(
    () =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
  );
  const f = fixture(fetcher);
  const first = f.sync.sync();
  await vi.waitFor(() => expect(finish).toBeDefined());
  const second = f.sync.sync(true);
  finish(Response.json(paid()));
  await Promise.all([first, second]);
  expect(fetcher).toHaveBeenCalledOnce();
  expect(f.deliver).toHaveBeenCalledOnce();
  await f.sync.close();
});

test("cloud failures back off to fifteen minutes and explicit retry bypasses the wait", async () => {
  vi.useFakeTimers();
  const claimHost = vi.fn(async () => {
    throw new Error("offline");
  });
  const deliver = vi.fn(async () => {});
  const sync = createPreviewEntitlementSync({
    client: { claimHost },
    authorization: () => auth,
    deliver,
    random: () => 1,
  });
  for (const minutes of [1, 2, 4, 8, 15, 15]) {
    await sync.sync();
    expect(sync.nextRefreshDelayMs()).toBe(minutes * 60_000);
    const count = claimHost.mock.calls.length;
    await sync.sync();
    expect(claimHost).toHaveBeenCalledTimes(count);
    expect(deliver).toHaveBeenLastCalledWith(null);
    await vi.advanceTimersByTimeAsync(minutes * 60_000);
  }
  await sync.sync();
  const count = claimHost.mock.calls.length;
  await sync.sync(true);
  expect(claimHost).toHaveBeenCalledTimes(count + 1);
  await sync.close();
});

test("account changes bypass a cached Free result without granting the old account's lease", async () => {
  vi.useFakeTimers();
  let current = auth;
  const claimHost = vi.fn(async () => ({ ...paid(), tier: "free" }));
  const sync = createPreviewEntitlementSync({
    client: { claimHost },
    authorization: () => current,
    deliver: vi.fn(async () => {}),
    random: () => 0,
  });
  await sync.sync();
  current = { ...auth, accessToken: "new-account-token" };
  await sync.sync();
  expect(claimHost).toHaveBeenCalledTimes(2);
  expect(claimHost).toHaveBeenLastCalledWith(
    auth.hostId,
    current.accessToken,
    expect.any(AbortSignal),
  );
  await sync.close();
});

const free = { tier: "free", serverLimit: 1 };
type AppleReconcile = NonNullable<
  Parameters<typeof createPreviewEntitlementSync>[0]["reconcileAppleSubscription"]
>;
function recoveryFixture() {
  const expiry = Date.now() + 20_000;
  let current: typeof auth | null = auth;
  const deliver = vi.fn<(lease: unknown) => Promise<void>>(async () => {});
  const claimHost = vi
    .fn<(host: string, token: string, signal: AbortSignal) => Promise<unknown>>()
    .mockResolvedValue(free)
    .mockResolvedValueOnce({ ...paid(), membershipExpiresAt: new Date(expiry).toISOString() });
  const reconcile = vi.fn<AppleReconcile>().mockResolvedValue({
    scope: "account",
    status: "free",
    verified: false,
    expiresAt: null,
  });
  const sync = createPreviewEntitlementSync({
    client: { claimHost },
    reconcileAppleSubscription: reconcile,
    authorization: () => current,
    deliver,
    random: () => 0,
  });
  return {
    expiry,
    deliver,
    claimHost,
    reconcile,
    sync,
    authorize: (value: typeof auth | null) => {
      current = value;
    },
  };
}
function committedStatus() {
  return {
    scope: "account" as const,
    status: "active" as const,
    verified: true,
    expiresAt: Date.now() + 300_000,
  };
}

test.each(["active", "ending"] as const)(
  "healthy Free withdraws first; durable %s status permits only one new lease claim",
  async (status) => {
    vi.useFakeTimers();
    const f = recoveryFixture();
    await f.sync.sync();
    vi.setSystemTime(f.expiry);
    const order: string[] = [];
    f.deliver.mockImplementation(async (lease) => {
      order.push(lease ? "lease" : "clear");
    });
    f.claimHost
      .mockImplementationOnce(async () => {
        order.push("free");
        return free;
      })
      .mockImplementationOnce(async () => {
        order.push("claim");
        return paid();
      });
    f.reconcile.mockImplementation(async (token) => {
      order.push("status");
      expect(token).toBe(auth.accessToken);
      expect(f.deliver).toHaveBeenLastCalledWith(null);
      return { ...committedStatus(), status };
    });
    const first = f.sync.sync(true);
    expect(f.sync.sync(true)).toBe(first);
    await first;
    expect(order).toEqual(["free", "clear", "status", "claim", "lease"]);
    expect(f.reconcile).toHaveBeenCalledOnce();
    expect(f.claimHost).toHaveBeenCalledTimes(3);
    expect(f.deliver).toHaveBeenLastCalledWith(expect.objectContaining({ tier: "premium" }));
    expect(JSON.stringify(f.deliver.mock.calls)).not.toContain(auth.accessToken);
    expect(vi.getTimerCount()).toBe(0);
    await f.sync.close();
  },
);

test.each([
  { scope: "account" as const, status: "free" as const, verified: false, expiresAt: null },
  { scope: "account" as const, status: "expired" as const, verified: true, expiresAt: 1 },
  {
    scope: "account" as const,
    status: "active" as const,
    verified: false,
    expiresAt: 9_999_999_999_999,
  },
  { scope: "account" as const, status: "ending" as const, verified: true, expiresAt: 1 },
])("nongranting reconciliation never issues a fresh claim: %j", async (status) => {
  vi.useFakeTimers();
  const f = recoveryFixture();
  await f.sync.sync();
  vi.setSystemTime(f.expiry);
  f.reconcile.mockResolvedValue(status);
  await f.sync.sync(true);
  expect(f.reconcile).toHaveBeenCalledOnce();
  expect(f.claimHost).toHaveBeenCalledTimes(2);
  expect(f.deliver).toHaveBeenLastCalledWith(null);
  await f.sync.close();
});

test.each([
  free,
  { tier: "premium" },
  { ...free, tier: "premium", expiresAt: new Date(0).toISOString() },
])("even committed paid status cannot grant without a valid fresh claim: %j", async (claim) => {
  vi.useFakeTimers();
  const f = recoveryFixture();
  await f.sync.sync();
  vi.setSystemTime(f.expiry);
  f.reconcile.mockResolvedValue(committedStatus());
  f.claimHost.mockResolvedValueOnce(free).mockResolvedValueOnce(claim);
  await f.sync.sync(true);
  expect(f.claimHost).toHaveBeenCalledTimes(3);
  expect(f.deliver).toHaveBeenLastCalledWith(null);
  await f.sync.close();
});

test("new Free accounts and early revocation never start Apple recovery", async () => {
  vi.useFakeTimers();
  const f = recoveryFixture();
  // No previously verified term.
  f.claimHost.mockReset().mockResolvedValue(free);
  await f.sync.sync();
  expect(f.reconcile).not.toHaveBeenCalled();
  f.claimHost.mockResolvedValueOnce({
    ...paid(),
    membershipExpiresAt: new Date(f.expiry).toISOString(),
  });
  await f.sync.sync(true);
  vi.setSystemTime(f.expiry - 1);
  await f.sync.sync(true);
  vi.setSystemTime(f.expiry);
  await f.sync.sync(true);
  expect(f.reconcile).not.toHaveBeenCalled();
  expect(f.sync.nextRefreshDelayMs()).toBe(45_000);
  await f.sync.close();
});

test.each(["auth", "malformed"])(
  "%s initial claim retires the term instead of reconciling it",
  async (kind) => {
    vi.useFakeTimers();
    const f = recoveryFixture();
    await f.sync.sync();
    vi.setSystemTime(f.expiry);
    if (kind === "auth")
      f.claimHost.mockRejectedValueOnce(new AuthClientError("ACCOUNT_AUTH_FAILED"));
    else f.claimHost.mockResolvedValueOnce({ tier: "premium" });
    await f.sync.sync(true);
    await f.sync.sync(true);
    expect(f.reconcile).not.toHaveBeenCalled();
    expect(f.deliver).toHaveBeenLastCalledWith(null);
    await f.sync.close();
  },
);

test("unknown outcomes consume at most four slots, with a 30s cooldown and fixed 120s deadline", async () => {
  vi.useFakeTimers();
  const f = recoveryFixture();
  await f.sync.sync();
  f.reconcile.mockRejectedValue(new Error("unknown server outcome"));
  for (const offset of [0, 30_000, 60_000, 90_000]) {
    vi.setSystemTime(f.expiry + offset);
    await f.sync.sync(true);
    const attempts = f.reconcile.mock.calls.length;
    vi.setSystemTime(f.expiry + offset + 29_999);
    await f.sync.sync(true);
    expect(f.reconcile).toHaveBeenCalledTimes(attempts);
    expect(f.deliver).toHaveBeenLastCalledWith(null);
  }
  expect(f.reconcile).toHaveBeenCalledTimes(4);
  vi.setSystemTime(f.expiry + 120_000);
  await f.sync.sync(true);
  expect(f.reconcile).toHaveBeenCalledTimes(4);
  expect(f.sync.nextRefreshDelayMs()).toBe(45_000);
  await f.sync.close();
});

test("status plus fresh claim share one 15s budget; late paid completion cannot deliver", async () => {
  vi.useFakeTimers();
  const f = recoveryFixture();
  await f.sync.sync();
  vi.setSystemTime(f.expiry);
  let finishStatus!: (status: Awaited<ReturnType<AppleReconcile>>) => void;
  let finishClaim!: (lease: unknown) => void;
  let recoverySignal: AbortSignal | undefined;
  f.reconcile.mockImplementation((_token, signal) => {
    recoverySignal = signal;
    return new Promise((resolve) => {
      finishStatus = resolve;
    });
  });
  f.claimHost.mockResolvedValueOnce(free).mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finishClaim = resolve;
      }),
  );
  const pending = f.sync.sync(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(f.deliver).toHaveBeenLastCalledWith(null);
  await vi.advanceTimersByTimeAsync(9_000);
  finishStatus(committedStatus());
  await vi.advanceTimersByTimeAsync(0);
  expect(f.claimHost).toHaveBeenCalledTimes(3);
  await vi.advanceTimersByTimeAsync(5_999);
  expect(recoverySignal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await pending;
  expect(recoverySignal?.aborted).toBe(true);
  expect(f.deliver).toHaveBeenLastCalledWith(null);
  const delivered = f.deliver.mock.calls.length;
  finishClaim(paid());
  await vi.advanceTimersByTimeAsync(0);
  expect(f.deliver).toHaveBeenCalledTimes(delivered);
  expect(vi.getTimerCount()).toBe(0);
  await f.sync.sync(true);
  expect(f.reconcile).toHaveBeenCalledOnce(); // Unknown outcome is not an immediate retry.
  await f.sync.close();
});

test("an attempt near epoch end is cut off at expiry+120s, not another 15s", async () => {
  vi.useFakeTimers();
  const f = recoveryFixture();
  await f.sync.sync();
  vi.setSystemTime(f.expiry + 119_000);
  let finish!: (status: Awaited<ReturnType<AppleReconcile>>) => void;
  let recoverySignal: AbortSignal | undefined;
  f.reconcile.mockImplementation((_token, signal) => {
    recoverySignal = signal;
    return new Promise((resolve) => {
      finish = resolve;
    });
  });
  const pending = f.sync.sync(true);
  await vi.advanceTimersByTimeAsync(999);
  expect(recoverySignal?.aborted).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  await pending;
  expect(recoverySignal?.aborted).toBe(true);
  finish(committedStatus());
  await vi.advanceTimersByTimeAsync(0);
  expect(f.claimHost).toHaveBeenCalledTimes(2);
  expect(f.deliver).toHaveBeenLastCalledWith(null);
  expect(vi.getTimerCount()).toBe(0);
  await f.sync.close();
});

test.each(["host", "token", "sign-out", "close"])(
  "%s aborts in-flight recovery and ignores late status",
  async (change) => {
    vi.useFakeTimers();
    const f = recoveryFixture();
    await f.sync.sync();
    vi.setSystemTime(f.expiry);
    let finish!: (status: Awaited<ReturnType<AppleReconcile>>) => void;
    let recoverySignal: AbortSignal | undefined;
    f.reconcile.mockImplementation((_token, signal) => {
      recoverySignal = signal;
      return new Promise((resolve) => {
        finish = resolve;
      });
    });
    const pending = f.sync.sync(true);
    await vi.advanceTimersByTimeAsync(0);
    if (change === "close") await f.sync.close();
    else {
      f.authorize(
        change === "sign-out"
          ? null
          : {
              ...auth,
              ...(change === "host"
                ? { hostId: "22222222-2222-4222-8222-222222222222" }
                : { accessToken: "rotated-token" }),
            },
      );
      await f.sync.sync(true);
    }
    await pending;
    expect(recoverySignal?.aborted).toBe(true);
    const claims = f.claimHost.mock.calls.length;
    finish(committedStatus());
    await vi.advanceTimersByTimeAsync(0);
    expect(f.claimHost).toHaveBeenCalledTimes(claims);
    expect(f.deliver).toHaveBeenLastCalledWith(null);
    expect(vi.getTimerCount()).toBe(0);
    if (change !== "close") await f.sync.close();
  },
);

test("successful bounded recovery removes its parent abort listener and deadline", async () => {
  vi.useFakeTimers();
  const f = recoveryFixture();
  await f.sync.sync();
  vi.setSystemTime(f.expiry);
  let inspectCleanup!: () => void;
  f.claimHost
    .mockImplementationOnce(async (_host, _token, signal) => {
      const add = vi.spyOn(signal, "addEventListener");
      const remove = vi.spyOn(signal, "removeEventListener");
      inspectCleanup = () => {
        expect(add).toHaveBeenCalledWith("abort", expect.any(Function), { once: true });
        expect(remove).toHaveBeenCalledWith("abort", add.mock.calls[0]![1]);
        add.mockRestore();
        remove.mockRestore();
      };
      return free;
    })
    .mockResolvedValueOnce(paid());
  f.reconcile.mockResolvedValue(committedStatus());
  await f.sync.sync(true);
  inspectCleanup();
  expect(vi.getTimerCount()).toBe(0);
  await f.sync.close();
});

test("a changed authorization without another sync cannot turn late status into a new claim", async () => {
  vi.useFakeTimers();
  const f = recoveryFixture();
  await f.sync.sync();
  vi.setSystemTime(f.expiry);
  let finish!: (status: Awaited<ReturnType<AppleReconcile>>) => void;
  f.reconcile.mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = f.sync.sync(true);
  await vi.advanceTimersByTimeAsync(0);
  f.authorize({ ...auth, accessToken: "another-account-token" });
  finish(committedStatus());
  await pending;
  expect(f.claimHost).toHaveBeenCalledTimes(2);
  expect(f.deliver).toHaveBeenLastCalledWith(null);
  expect(vi.getTimerCount()).toBe(0);
  await f.sync.close();
});

test("a failed fresh claim after committed status cannot retain or mint paid access", async () => {
  vi.useFakeTimers();
  const f = recoveryFixture();
  await f.sync.sync();
  vi.setSystemTime(f.expiry);
  f.reconcile.mockResolvedValue(committedStatus());
  f.claimHost
    .mockResolvedValueOnce(free)
    .mockRejectedValueOnce(new AuthClientError("ACCOUNT_AUTH_FAILED"));
  await f.sync.sync(true);
  expect(f.claimHost).toHaveBeenCalledTimes(3);
  expect(f.deliver).toHaveBeenLastCalledWith(null);
  expect(vi.getTimerCount()).toBe(0);
  await f.sync.close();
});

const account = "33333333-3333-4333-8333-333333333333";
function sessionToken(sub: string, issued: number) {
  const part = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  return `${part({ alg: "HS256", typ: "JWT" })}.${part({ sub, iat: issued })}.signature`;
}
function rotationFixture() {
  let current = { ...auth, accessToken: sessionToken(account, 1) };
  const claimHost = vi.fn<(hostId: string, token: string) => Promise<unknown>>();
  claimHost.mockResolvedValueOnce(paid());
  const deliver = vi.fn(async (_lease: unknown) => {});
  const sync = createPreviewEntitlementSync({
    client: { claimHost },
    authorization: () => current,
    deliver,
  });
  const rotate = (sub = account) => {
    current = { ...auth, accessToken: sessionToken(sub, 2) };
  };
  return { sync, claimHost, deliver, rotate };
}

test("a same-account token refresh keeps the paid lease while the new claim is pending", async () => {
  const f = rotationFixture();
  await f.sync.sync();
  let finish!: (value: unknown) => void;
  f.claimHost.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  f.rotate();
  const pending = f.sync.sync();
  await vi.waitFor(() => expect(finish).toBeDefined());
  expect(f.deliver).not.toHaveBeenCalledWith(null);
  finish(paid());
  await pending;
  expect(f.deliver).not.toHaveBeenCalledWith(null);
  expect(f.deliver).toHaveBeenLastCalledWith(expect.objectContaining({ tier: "premium" }));
  await f.sync.close();
});

test("a same-account token refresh keeps the unexpired paid lease when the service is unreachable", async () => {
  const f = rotationFixture();
  await f.sync.sync();
  f.claimHost.mockRejectedValueOnce(new AuthClientError("ACCOUNT_UNAVAILABLE"));
  f.rotate();
  await f.sync.sync();
  expect(f.deliver).not.toHaveBeenCalledWith(null);
  expect(f.deliver).toHaveBeenLastCalledWith(expect.objectContaining({ tier: "premium" }));
  await f.sync.close();
});

test("a token refresh during an in-flight claim does not withdraw the paid lease", async () => {
  const f = rotationFixture();
  await f.sync.sync();
  let finish!: (value: unknown) => void;
  f.claimHost.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const pending = f.sync.sync(true);
  await vi.waitFor(() => expect(finish).toBeDefined());
  f.rotate();
  finish(paid());
  await pending;
  expect(f.deliver).not.toHaveBeenCalledWith(null);
  await f.sync.close();
});

test("a token for another account still clears the paid lease before the new claim answers", async () => {
  const f = rotationFixture();
  await f.sync.sync();
  let finish!: (value: unknown) => void;
  f.claimHost.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  f.rotate("44444444-4444-4444-8444-444444444444");
  const pending = f.sync.sync();
  await vi.waitFor(() => expect(f.deliver).toHaveBeenLastCalledWith(null));
  finish(paid());
  await pending;
  await f.sync.close();
});

test("a refused claim after a same-account token refresh still clears the paid lease", async () => {
  const f = rotationFixture();
  await f.sync.sync();
  f.claimHost.mockRejectedValueOnce(new AuthClientError("ACCOUNT_AUTH_REQUIRED"));
  f.rotate();
  await f.sync.sync();
  expect(f.deliver).toHaveBeenLastCalledWith(null);
  await f.sync.close();
});

test("only the account service's Free answer is reported as Free", async () => {
  const run = async (fetcher: typeof fetch) => {
    const onFree = vi.fn();
    const client = createSupabaseAuthClient(
      { projectUrl: url, publishableKey: "sb_publishable_fixture_public_key_1234" },
      { fetch: fetcher },
    );
    const sync = createPreviewEntitlementSync({
      client,
      authorization: () => auth,
      deliver: vi.fn(async () => {}),
      onFree,
    });
    await sync.sync(true);
    await sync.close();
    return onFree;
  };
  expect(await run(async () => Response.json({ tier: "free", serverLimit: 1 }))).toHaveBeenCalled();
  expect(await run(async () => Response.json(paid()))).not.toHaveBeenCalled();
  const offline = await run(async () => {
    throw new TypeError("network down");
  });
  expect(offline).not.toHaveBeenCalled();
});
