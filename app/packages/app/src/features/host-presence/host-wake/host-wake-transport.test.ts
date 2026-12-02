import { describe, expect, it, vi } from "vitest";
import { createHostWakeSync } from "./host-wake-transport";
import { NO_WAKE } from "./contract";
import { createHostWake } from "./wake";

function composition(options: { signedIn?: boolean } = {}) {
  const wake = createHostWake({
    sender: { send: async () => 1 },
    readAccount: async () => ({ userId: "account-1", generation: 1 }),
    sessionCurrent: () => options.signedIn ?? true,
  });
  return wake;
}

const grant = {
  allowed: true,
  targets: [{ mac: "AA:BB:CC:DD:EE:01", broadcast: "192.168.1.255" }],
};

describe("createHostWakeSync", () => {
  it("does not cache or persist a reply after the account is removed", async () => {
    const wake = composition();
    let finish!: (value: { ok: boolean; code: null; grant: typeof grant }) => void;
    const requestHostWakeGrant = vi.fn(
      () =>
        new Promise<{ ok: boolean; code: null; grant: typeof grant }>((resolve) => {
          finish = resolve;
        }),
    );
    const onGrant = vi.fn();
    const sync = createHostWakeSync({ client: { requestHostWakeGrant }, wake, onGrant });
    const pending = sync.sync();
    await vi.waitFor(() => expect(requestHostWakeGrant).toHaveBeenCalledOnce());
    wake.account.clear();
    finish({ ok: true, code: null, grant });
    await pending;
    expect(wake.grants.read()).toBe(NO_WAKE);
    expect(onGrant).not.toHaveBeenCalled();
  });
  it("caches the host grant while the client is signed in", async () => {
    const wake = composition();
    const requestHostWakeGrant = vi.fn(async () => ({ ok: true, code: null, grant }));
    const sync = createHostWakeSync({ client: { requestHostWakeGrant }, wake });

    await expect(sync.sync()).resolves.toEqual(grant);
    expect(requestHostWakeGrant).toHaveBeenCalledTimes(1);
    expect(wake.grants.read()).toEqual(grant);
  });

  it("never asks the host while signed out and clears any cached grant", async () => {
    const wake = composition({ signedIn: false });
    wake.grants.apply(grant);
    const requestHostWakeGrant = vi.fn();
    const sync = createHostWakeSync({ client: { requestHostWakeGrant }, wake });

    await expect(sync.sync()).resolves.toBe(NO_WAKE);
    expect(requestHostWakeGrant).not.toHaveBeenCalled();
    expect(wake.grants.read()).toBe(NO_WAKE);
  });

  it("clears the cache on an explicit denied grant", async () => {
    const wake = composition();
    wake.grants.apply(grant);
    const denied = createHostWakeSync({
      client: {
        requestHostWakeGrant: async () => ({ ok: false, code: "WAKE_UNAVAILABLE", grant: null }),
      },
      wake,
    });
    await expect(denied.sync()).resolves.toBe(NO_WAKE);
    expect(wake.grants.read()).toBe(NO_WAKE);
  });

  it("keeps the last grant when the host becomes unreachable", async () => {
    const wake = composition();
    wake.grants.apply(grant);
    const failing = createHostWakeSync({
      client: {
        requestHostWakeGrant: async () => {
          throw new Error("offline");
        },
      },
      wake,
    });
    await expect(failing.sync()).resolves.toEqual(grant);
    expect(wake.grants.read()).toEqual(grant);
  });

  it("clear() drops the sign-in snapshot and the grant", async () => {
    const wake = composition();
    const sync = createHostWakeSync({
      client: { requestHostWakeGrant: async () => ({ ok: true, code: null, grant }) },
      wake,
    });
    await sync.sync();
    expect(wake.account.signedIn()).toBe(true);
    expect(wake.grants.read()).toEqual(grant);

    sync.clear();
    expect(wake.account.signedIn()).toBe(false);
    expect(wake.grants.read()).toBe(NO_WAKE);
  });

  it("a superseded sync never clears or restores a newer grant", async () => {
    const wake = composition();
    wake.grants.apply(grant);
    const pendingResult: {
      resolve?: (value: { ok: boolean; code: string | null; grant: null }) => void;
    } = {};
    let current = true;
    const sync = createHostWakeSync({
      client: {
        requestHostWakeGrant: () =>
          new Promise<{ ok: boolean; code: string | null; grant: null }>((resolve) => {
            pendingResult.resolve = resolve;
          }),
      },
      wake,
      isCurrent: () => current,
    });
    const pending = sync.sync();
    for (let index = 0; index < 10 && !pendingResult.resolve; index += 1) {
      await Promise.resolve();
    }
    current = false;
    pendingResult.resolve?.({ ok: false, code: "WAKE_PERMISSION_DENIED", grant: null });
    await pending;
    expect(wake.grants.read()).toEqual(grant);
  });

  it("a superseded sync does not clear on an account sign-out read", async () => {
    const wake = composition({ signedIn: false });
    wake.grants.apply(grant);
    const sync = createHostWakeSync({
      client: { requestHostWakeGrant: async () => ({ ok: true, code: null, grant }) },
      wake,
      isCurrent: () => false,
    });
    await expect(sync.sync()).resolves.toEqual(grant);
    expect(wake.grants.read()).toEqual(grant);
  });
});
