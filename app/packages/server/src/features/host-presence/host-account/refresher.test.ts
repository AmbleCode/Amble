import { expect, test, vi } from "vitest";
import {
  HOST_ACCOUNT_AUTH_REQUIRED,
  HOST_ACCOUNT_REQUEST_INVALID,
  HOST_ACCOUNT_UNAVAILABLE,
  type HostAccountPlan,
  type HostAccountTokens,
} from "../../../integrations/supabase/host-account.js";
import { createHostAccountRefresher } from "./refresher.js";

const NOW = Date.parse("2026-06-01T00:00:00.000Z");
const HOST_ID = "11111111-1111-4111-8111-111111111111";
const flush = () => new Promise((resolve) => setImmediate(resolve));
const tokens = (): HostAccountTokens => ({
  access: "a".repeat(24),
  refresh: "b".repeat(24),
  accessExpiresAt: NOW + 3_600_000,
  subject: "11111111-1111-4111-8111-111111111111",
});
const paid = (): HostAccountPlan => ({
  tier: "premium",
  expiresAt: new Date(NOW + 90_000).toISOString(),
  membershipExpiresAt: new Date(NOW + 300_000).toISOString(),
});

function client() {
  return {
    signIn: vi.fn(async () => tokens()),
    refresh: vi.fn(async () => tokens()),
    claim: vi.fn(async (): Promise<HostAccountPlan> => paid()),
  };
}

function harness(overrides: Partial<ReturnType<typeof client>> = {}) {
  const scheduled: { task: () => void; delay: number }[] = [];
  const apply = vi.fn();
  const authorize = vi.fn();
  const onSessionChanged = vi.fn();
  const calls = { ...client(), ...overrides };
  const refresher = createHostAccountRefresher({
    client: calls,
    hostId: HOST_ID,
    apply,
    authorize,
    onSessionChanged,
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
    refresher,
    apply,
    authorize,
    onSessionChanged,
    calls,
    scheduled,
    async fire() {
      const entry = scheduled.shift();
      if (!entry) throw new Error("no scheduled run");
      entry.task();
      await flush();
    },
  };
}

test("signs in, claims the verified lease and renews inside the lease window", async () => {
  const f = harness();
  f.refresher.start();
  await f.fire();
  expect(f.calls.signIn).toHaveBeenCalledOnce();
  expect(f.calls.claim).toHaveBeenCalledWith(expect.any(String), HOST_ID, "claim");
  expect(f.apply).toHaveBeenLastCalledWith({
    tier: "premium",
    expiresAt: paid().expiresAt,
    membershipExpiresAt: paid().membershipExpiresAt,
  });
  expect(f.scheduled.at(-1)?.delay).toBe(45_000);
  await f.fire();
  expect(f.calls.claim).toHaveBeenLastCalledWith(expect.any(String), HOST_ID, "heartbeat");
  f.refresher.close();
});

test("a Free plan clears paid access and polls slowly", async () => {
  const f = harness({
    claim: vi.fn(
      async (): Promise<HostAccountPlan> => ({
        tier: "free",
        expiresAt: new Date(NOW + 90_000).toISOString(),
        membershipExpiresAt: null,
      }),
    ),
  });
  f.refresher.start();
  await f.fire();
  expect(f.apply).toHaveBeenLastCalledWith(null);
  expect(f.scheduled.at(-1)?.delay).toBe(300_000);
  f.refresher.close();
});

test("a transport failure preserves the current lease and backs off", async () => {
  const f = harness({
    claim: vi.fn(async (): Promise<HostAccountPlan> => {
      throw new Error(HOST_ACCOUNT_UNAVAILABLE);
    }),
  });
  f.refresher.start();
  await f.fire();
  expect(f.apply).not.toHaveBeenCalled();
  expect(f.scheduled.at(-1)?.delay).toBe(48_000);
  f.refresher.close();
});

test("a failed renewal re-claims instead of repeating a stale heartbeat", async () => {
  // A lapsed or rotated live lease makes the server reject a heartbeat with
  // ACCOUNT_SERVER_CONFLICT; before this fix the refresher kept sending the same
  // heartbeat and stayed wedged until a restart.
  const actions: string[] = [];
  const f = harness({
    claim: vi.fn(async (_token: string, _hostId: string, action: "claim" | "heartbeat") => {
      actions.push(action);
      if (actions.length === 2) throw new Error(HOST_ACCOUNT_UNAVAILABLE);
      return paid();
    }),
  });
  f.refresher.start();
  await f.fire();
  await f.fire();
  expect(actions).toEqual(["claim", "heartbeat"]);
  await f.fire();
  expect(actions).toEqual(["claim", "heartbeat", "claim"]);
  f.refresher.close();
});

test("a rejected session clears paid access and re-signs in on the next run", async () => {
  let attempts = 0;
  const f = harness({
    claim: vi.fn(async (): Promise<HostAccountPlan> => {
      attempts++;
      if (attempts === 1) throw new Error(HOST_ACCOUNT_AUTH_REQUIRED);
      return paid();
    }),
  });
  f.refresher.start();
  await f.fire();
  expect(f.apply).toHaveBeenLastCalledWith(null);
  await f.fire();
  expect(f.calls.signIn).toHaveBeenCalledTimes(2);
  expect(f.apply).toHaveBeenLastCalledWith(expect.objectContaining({ tier: "premium" }));
  f.refresher.close();
});

test("a malformed lease response fails closed", async () => {
  const f = harness({
    claim: vi.fn(async (): Promise<HostAccountPlan> => {
      throw new Error(HOST_ACCOUNT_REQUEST_INVALID);
    }),
  });
  f.refresher.start();
  await f.fire();
  expect(f.apply).toHaveBeenLastCalledWith(null);
  f.refresher.close();
});

test("an expiring access token is refreshed without a new sign-in", async () => {
  const f = harness({
    signIn: vi.fn(async () => ({ ...tokens(), accessExpiresAt: NOW + 30_000 })),
  });
  f.refresher.start();
  await f.fire();
  expect(f.calls.signIn).toHaveBeenCalledOnce();
  await f.fire();
  expect(f.calls.refresh).toHaveBeenCalledOnce();
  expect(f.calls.signIn).toHaveBeenCalledOnce();
  f.refresher.close();
});

test("close stops further refreshes", async () => {
  const f = harness();
  f.refresher.start();
  await f.fire();
  f.refresher.close();
  expect(f.scheduled).toHaveLength(0);
  expect(f.calls.claim).toHaveBeenCalledOnce();
});

test("installs the account bearer for managed AI and clears it on close", async () => {
  const f = harness();
  f.refresher.start();
  await f.fire();
  expect(f.authorize).toHaveBeenCalledWith({
    token: "a".repeat(24),
    subject: "11111111-1111-4111-8111-111111111111",
    hostId: HOST_ID,
  });
  f.refresher.close();
  expect(f.authorize).toHaveBeenLastCalledWith(null);
});

test("a rejected session clears the managed-AI bearer", async () => {
  const f = harness({
    claim: vi.fn(async (): Promise<HostAccountPlan> => {
      throw new Error(HOST_ACCOUNT_AUTH_REQUIRED);
    }),
  });
  f.refresher.start();
  await f.fire();
  expect(f.authorize).toHaveBeenLastCalledWith(null);
  f.refresher.close();
});

test("exposes the live account session for in-process installers and drops it on close", async () => {
  const f = harness();
  expect(f.refresher.session()).toBeNull();
  f.refresher.start();
  await f.fire();
  expect(f.refresher.session()).toEqual({
    hostId: HOST_ID,
    accessToken: "a".repeat(24),
    expiresAt: NOW + 3_600_000,
  });
  expect(f.onSessionChanged).toHaveBeenCalled();
  f.refresher.close();
  expect(f.refresher.session()).toBeNull();
  expect(f.onSessionChanged).toHaveBeenCalledTimes(2);
});
