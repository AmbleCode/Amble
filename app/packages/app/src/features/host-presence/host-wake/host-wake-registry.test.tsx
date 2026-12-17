/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearHostWakeGrants,
  forgetHostWake,
  hostWakeFor,
  mountHostWakeSync,
  rearmHostWakeSync,
  refreshHostWakeGrant,
} from "./host-wake-registry";
import { useHostWakeAction } from "./use-host-wake";
import { createHostWake } from "./wake";

interface GrantPayload {
  readonly allowed: boolean;
  readonly targets: readonly { readonly mac: string; readonly broadcast: string }[];
}

const GRANT: GrantPayload = {
  allowed: true,
  targets: [{ mac: "AA:BB:CC:DD:EE:01", broadcast: "192.168.1.255" }],
};

function composition(signedIn = true) {
  return createHostWake({
    sender: { send: async () => 1 },
    readAccount: async () => ({ userId: "account-1", generation: 1 }),
    sessionCurrent: () => signedIn,
    retryDelaysMs: [0],
    reconnectWaitMs: 0,
  });
}

function grantClient(grant: GrantPayload) {
  return { requestHostWakeGrant: async () => ({ ok: true, code: null, grant }) };
}

describe("host-wake registry", () => {
  it("syncs on mount, keeps the grant after unmount, and clears on demand", async () => {
    const wake = composition();
    const unmount = mountHostWakeSync({
      serverId: "host-keep",
      client: grantClient(GRANT),
      composition: wake,
      refreshMs: 0,
    });
    await waitFor(() => expect(wake.grants.read()).toEqual(GRANT));

    unmount();
    // Cached for an offline wake; clearing is explicit (sign-out / removal).
    expect(wake.grants.read()).toEqual(GRANT);
    clearHostWakeGrants();
    expect(wake.grants.read().allowed).toBe(false);
  });

  it("suppresses a stale response from a superseded connection", async () => {
    const wake = composition();
    const pending: { resolve?: (value: { ok: boolean; code: null; grant: GrantPayload }) => void } =
      {};
    const oldClient = {
      requestHostWakeGrant: () =>
        new Promise<{ ok: boolean; code: null; grant: GrantPayload }>((resolve) => {
          pending.resolve = resolve;
        }),
    };
    mountHostWakeSync({
      serverId: "host-stale",
      client: oldClient,
      composition: wake,
      refreshMs: 0,
    });

    const newerGrant: GrantPayload = {
      allowed: true,
      targets: [{ mac: "AA:BB:CC:DD:EE:02", broadcast: "10.0.0.255" }],
    };
    mountHostWakeSync({
      serverId: "host-stale",
      client: grantClient(newerGrant),
      composition: wake,
      refreshMs: 0,
    });
    await waitFor(() => expect(wake.grants.read()).toEqual(newerGrant));

    pending.resolve?.({ ok: true, code: null, grant: GRANT });
    await act(async () => {
      await Promise.resolve();
    });
    expect(wake.grants.read()).toEqual(newerGrant);
  });

  it("drives the wake action from the cached grant through the public hook", async () => {
    const wake = composition();
    const unmount = mountHostWakeSync({
      serverId: "host-action",
      client: grantClient(GRANT),
      composition: wake,
    });
    await waitFor(() => expect(wake.grants.read()).toEqual(GRANT));
    unmount();
    expect(hostWakeFor("host-action")).toBe(wake);

    const view = renderHook(() => useHostWakeAction("host-action"));
    await act(async () => {
      await view.result.current.wake();
    });
    expect(view.result.current.status).toMatchObject({ status: "sent" });
    clearHostWakeGrants();
  });

  it("gates sync behind the advertised host capability", async () => {
    const wake = composition();
    const client = grantClient(GRANT);
    let capable = false;
    const unmount = mountHostWakeSync({
      serverId: "host-gate",
      client,
      composition: wake,
      capability: () => capable,
      refreshMs: 5,
    });
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(wake.grants.read().allowed).toBe(false);

    capable = true;
    await waitFor(() => expect(wake.grants.read()).toEqual(GRANT), { timeout: 1000 });
    unmount();
  });

  it("forgetHostWake clears the caches and drops the host entry", async () => {
    const wake = composition();
    const unmount = mountHostWakeSync({
      serverId: "host-forget",
      client: grantClient(GRANT),
      composition: wake,
      refreshMs: 0,
    });
    await waitFor(() => expect(wake.grants.read()).toEqual(GRANT));
    unmount();

    forgetHostWake("host-forget");
    expect(wake.grants.read().allowed).toBe(false);
    expect(hostWakeFor("host-forget")).not.toBe(wake);
    clearHostWakeGrants();
  });
});

describe("host-wake registry timer ownership", () => {
  it("a settings save refreshes only its host and supersedes an older pending grant", async () => {
    const wake = composition();
    let finishOld!: (value: { ok: boolean; code: null; grant: GrantPayload }) => void;
    const first = {
      requestHostWakeGrant: vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              finishOld = resolve;
            }),
        )
        .mockResolvedValue({ ok: false, code: "WAKE_PERMISSION_DENIED", grant: null }),
    };
    const other = { requestHostWakeGrant: vi.fn(grantClient(GRANT).requestHostWakeGrant) };
    const disposeFirst = mountHostWakeSync({
      serverId: "changed",
      client: first,
      composition: wake,
      refreshMs: 0,
    });
    const disposeOther = mountHostWakeSync({
      serverId: "unchanged",
      client: other,
      composition: composition(),
      refreshMs: 0,
    });
    await vi.advanceTimersByTimeAsync(1);
    refreshHostWakeGrant("changed");
    await vi.advanceTimersByTimeAsync(1);
    expect(first.requestHostWakeGrant).toHaveBeenCalledTimes(2);
    expect(other.requestHostWakeGrant).toHaveBeenCalledTimes(1);
    finishOld({ ok: true, code: null, grant: GRANT });
    await vi.advanceTimersByTimeAsync(1);
    expect(wake.grants.read().allowed).toBe(false);
    disposeFirst();
    disposeOther();
  });
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    clearHostWakeGrants();
  });

  it("does not restore an older grant after a newer refresh denies access", async () => {
    const wake = composition();
    let finishOld: ((result: { ok: boolean; code: null; grant: GrantPayload }) => void) | undefined;
    const client = {
      requestHostWakeGrant: vi.fn(() => {
        if (client.requestHostWakeGrant.mock.calls.length === 1) {
          return new Promise<{ ok: boolean; code: null; grant: GrantPayload }>((resolve) => {
            finishOld = resolve;
          });
        }
        return Promise.resolve({ ok: false, code: "WAKE_PERMISSION_DENIED", grant: null });
      }),
    };
    const unmount = mountHostWakeSync({
      serverId: "host-refresh-order",
      client,
      composition: wake,
      refreshMs: 1000,
    });
    await vi.advanceTimersByTimeAsync(1);
    expect(client.requestHostWakeGrant).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1000);
    expect(client.requestHostWakeGrant).toHaveBeenCalledTimes(2);
    expect(wake.grants.read().allowed).toBe(false);

    finishOld?.({ ok: true, code: null, grant: GRANT });
    await vi.advanceTimersByTimeAsync(1);
    expect(wake.grants.read().allowed).toBe(false);
    unmount();
  });

  it("clear stops the refresh timer and a later mount syncs again", async () => {
    const wake = composition();
    const client = { requestHostWakeGrant: vi.fn(grantClient(GRANT).requestHostWakeGrant) };
    mountHostWakeSync({
      serverId: "host-timer-clear",
      client,
      composition: wake,
      refreshMs: 1000,
    });
    await vi.advanceTimersByTimeAsync(1000);
    expect(client.requestHostWakeGrant).toHaveBeenCalledTimes(2);

    clearHostWakeGrants();
    await vi.advanceTimersByTimeAsync(5000);
    expect(client.requestHostWakeGrant).toHaveBeenCalledTimes(2);
    expect(wake.grants.read().allowed).toBe(false);

    // A later sign-in mount is not stranded by the clear.
    const relogin = { requestHostWakeGrant: vi.fn(grantClient(GRANT).requestHostWakeGrant) };
    mountHostWakeSync({
      serverId: "host-timer-clear",
      client: relogin,
      composition: wake,
      refreshMs: 0,
    });
    await vi.advanceTimersByTimeAsync(1);
    expect(wake.grants.read()).toEqual(GRANT);
  });

  it("forget stops the refresh timer and drops the host", async () => {
    const wake = composition();
    const client = { requestHostWakeGrant: vi.fn(grantClient(GRANT).requestHostWakeGrant) };
    mountHostWakeSync({
      serverId: "host-timer-forget",
      client,
      composition: wake,
      refreshMs: 1000,
    });
    await vi.advanceTimersByTimeAsync(1000);
    expect(client.requestHostWakeGrant).toHaveBeenCalledTimes(2);

    forgetHostWake("host-timer-forget");
    await vi.advanceTimersByTimeAsync(5000);
    expect(client.requestHostWakeGrant).toHaveBeenCalledTimes(2);
    expect(wake.grants.read().allowed).toBe(false);
    expect(hostWakeFor("host-timer-forget")).not.toBe(wake);
  });

  it("a replacing mount kills the previous client's timer", async () => {
    const wake = composition();
    const oldClient = { requestHostWakeGrant: vi.fn(grantClient(GRANT).requestHostWakeGrant) };
    mountHostWakeSync({
      serverId: "host-timer-remount",
      client: oldClient,
      composition: wake,
      refreshMs: 1000,
    });
    await vi.advanceTimersByTimeAsync(1000);
    expect(oldClient.requestHostWakeGrant).toHaveBeenCalledTimes(2);

    const newClient = { requestHostWakeGrant: vi.fn(grantClient(GRANT).requestHostWakeGrant) };
    mountHostWakeSync({
      serverId: "host-timer-remount",
      client: newClient,
      composition: wake,
      refreshMs: 1000,
    });
    await vi.advanceTimersByTimeAsync(1000);
    expect(oldClient.requestHostWakeGrant).toHaveBeenCalledTimes(2);
    expect(newClient.requestHostWakeGrant.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("a sign-out clear rearms on sign-in without a remount", async () => {
    let signedIn = true;
    const wake = createHostWake({
      sender: { send: async () => 1 },
      readAccount: async () => ({ userId: "account-1", generation: 1 }),
      sessionCurrent: () => signedIn,
    });
    const client = { requestHostWakeGrant: vi.fn(grantClient(GRANT).requestHostWakeGrant) };
    mountHostWakeSync({
      serverId: "host-timer-relogin",
      client,
      composition: wake,
      refreshMs: 1000,
    });
    await vi.advanceTimersByTimeAsync(1);
    expect(client.requestHostWakeGrant).toHaveBeenCalledTimes(1);
    expect(wake.grants.read()).toEqual(GRANT);

    signedIn = false;
    clearHostWakeGrants();
    await vi.advanceTimersByTimeAsync(3000);
    expect(client.requestHostWakeGrant).toHaveBeenCalledTimes(1);
    expect(wake.grants.read().allowed).toBe(false);

    // The account lifecycle rearm call resumes the existing connection.
    signedIn = true;
    rearmHostWakeSync();
    await vi.advanceTimersByTimeAsync(1);
    expect(client.requestHostWakeGrant).toHaveBeenCalledTimes(2);
    expect(wake.grants.read()).toEqual(GRANT);

    // The refresh interval is live again, not just the one-shot sync.
    await vi.advanceTimersByTimeAsync(1000);
    expect(client.requestHostWakeGrant.mock.calls.length).toBeGreaterThanOrEqual(3);
  });

  it("a delayed pre-signout response cannot apply after a rearm", async () => {
    const wake = composition();
    const staleGrant: GrantPayload = {
      allowed: true,
      targets: [{ mac: "AA:BB:CC:DD:EE:01", broadcast: "192.168.1.255" }],
    };
    const freshGrant: GrantPayload = {
      allowed: true,
      targets: [{ mac: "AA:BB:CC:DD:EE:02", broadcast: "10.0.0.255" }],
    };
    const pending: {
      resolve?: (value: { ok: boolean; code: null; grant: GrantPayload }) => void;
    } = {};
    let calls = 0;
    const client = {
      requestHostWakeGrant: vi.fn(() => {
        calls += 1;
        if (calls === 1) {
          return new Promise<{ ok: boolean; code: null; grant: GrantPayload }>((resolve) => {
            pending.resolve = resolve;
          });
        }
        return Promise.resolve({ ok: true, code: null, grant: freshGrant });
      }),
    };
    mountHostWakeSync({
      serverId: "host-late",
      client,
      composition: wake,
      refreshMs: 0,
    });
    await vi.advanceTimersByTimeAsync(1);
    expect(client.requestHostWakeGrant).toHaveBeenCalledTimes(1);

    clearHostWakeGrants(); // sign-out while the first request is still in flight
    rearmHostWakeSync(); // sign-in success before the old response arrives
    await vi.advanceTimersByTimeAsync(1);
    expect(wake.grants.read()).toEqual(freshGrant);

    pending.resolve?.({ ok: true, code: null, grant: staleGrant });
    await vi.advanceTimersByTimeAsync(1);
    expect(wake.grants.read()).toEqual(freshGrant);
  });

  it("repeated rearm never stacks refresh intervals", async () => {
    const wake = composition();
    const client = { requestHostWakeGrant: vi.fn(grantClient(GRANT).requestHostWakeGrant) };
    mountHostWakeSync({
      serverId: "host-rearm-repeats",
      client,
      composition: wake,
      refreshMs: 1000,
    });
    // Repeated rearm must restart this mount's single interval, not stack more.
    // (Other latent records from earlier tests also rearm, so assert on ticks.)
    await vi.advanceTimersByTimeAsync(1); // initial run
    rearmHostWakeSync();
    rearmHostWakeSync();
    await vi.advanceTimersByTimeAsync(1); // flush both rearm runs; the interval is 1000ms
    const before = client.requestHostWakeGrant.mock.calls.length;
    // The first rearm can be superseded before it reaches the host.
    expect(before).toBe(2);
    await vi.advanceTimersByTimeAsync(1000);
    expect(client.requestHostWakeGrant.mock.calls.length).toBe(before + 1);
  });
});
