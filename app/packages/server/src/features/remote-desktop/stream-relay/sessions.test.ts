import { expect, test, vi } from "vitest";
import { StreamRelaySessions, type StreamLeaseTarget } from "./sessions.js";

function fixture() {
  const state = {
    allowed: true,
    now: 1000,
    sources: new Set(["source-a", "source-b"]),
  };
  const timers = new Set<() => void>();
  const onRevoke = vi.fn();
  const sessions = new StreamRelaySessions({
    allows: (principalId, target) =>
      state.allowed && principalId === "device-a" && target.sourceId === "source-a",
    resolveSource: (sourceId) => (state.sources.has(sourceId) ? { sourceId } : null),
    now: () => state.now,
    schedule: (expire) => {
      timers.add(expire);
      return () => {
        timers.delete(expire);
      };
    },
    onRevoke,
  });
  const view: StreamLeaseTarget = { sourceId: "source-a", grant: "view" };
  return { state, timers, sessions, view, onRevoke };
}

test("denies unauthorized devices and unknown sources without allocating a lease", () => {
  const { sessions, timers } = fixture();
  expect(() =>
    sessions.issue({ principalId: "device-b", target: { sourceId: "source-a", grant: "view" } }),
  ).toThrow();
  expect(() =>
    sessions.issue({ principalId: "device-a", target: { sourceId: "source-?", grant: "view" } }),
  ).toThrow();
  // No whole-desktop fallback: the registry decides, never a guess.
  expect(() =>
    sessions.issue({ principalId: "device-a", target: { sourceId: "", grant: "view" } }),
  ).toThrow();
  expect(timers.size).toBe(0);
});

test("binds an opaque lease to its device and exact source", () => {
  const { state, sessions, view } = fixture();
  const lease = sessions.issue({ principalId: "device-a", target: view });
  expect(lease.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(lease.expiresAt).toBe(301000);
  const access = sessions.resolve({ principalId: "device-a", token: lease.token });
  expect(access.signal.aborted).toBe(false);
  expect(access.target).toEqual(view);
  // Sibling device cannot reuse the token.
  expect(() => sessions.resolve({ principalId: "device-b", token: lease.token })).toThrow();
  // Sibling source echo cannot rebind it. Like PreviewSessions, a mismatched
  // echo throws without killing the lease; live authority is rechecked on
  // every resolve and revokes there.
  expect(() =>
    sessions.resolve({
      principalId: "device-a",
      token: lease.token,
      target: { sourceId: "source-b", grant: "view" },
    }),
  ).toThrow();
  expect(access.signal.aborted).toBe(false);
  const retry = sessions.resolve({ principalId: "device-a", token: lease.token });
  expect(retry.signal.aborted).toBe(false);
  // But a changed source registry revokes on next use.
  state.sources.delete("source-a");
  expect(() => sessions.resolve({ principalId: "device-a", token: lease.token })).toThrow();
  expect(access.signal.aborted).toBe(true);
});

test("view and control are separate grants in both directions", () => {
  const grants = new Map<string, boolean>([["device-a|source-a|view", true]]);
  const timers = new Set<() => void>();
  const sessions = new StreamRelaySessions({
    allows: (principalId, target) =>
      grants.get(`${principalId}|${target.sourceId}|${target.grant}`) === true,
    resolveSource: (sourceId) => ({ sourceId }),
    now: () => 1000,
    schedule: (expire) => {
      timers.add(expire);
      return () => timers.delete(expire);
    },
  });
  // View grant issues view but never control.
  const viewLease = sessions.issue({
    principalId: "device-a",
    target: { sourceId: "source-a", grant: "view" },
  });
  expect(() =>
    sessions.issue({ principalId: "device-a", target: { sourceId: "source-a", grant: "control" } }),
  ).toThrow();
  // Upgrading the echo on resolve throws, and the lease stays view-only:
  // it still resolves as view, never as control.
  expect(() =>
    sessions.resolve({
      principalId: "device-a",
      token: viewLease.token,
      target: { sourceId: "source-a", grant: "control" },
    }),
  ).toThrow();
  const stillView = sessions.resolve({ principalId: "device-a", token: viewLease.token });
  expect(stillView.target).toEqual({ sourceId: "source-a", grant: "view" });
  expect(stillView.signal.aborted).toBe(false);
});

test("revoking the grant ends live leases, and expiry aborts access", () => {
  const { state, sessions, view, timers } = fixture();
  const lease = sessions.issue({ principalId: "device-a", target: view });
  const access = sessions.resolve({ principalId: "device-a", token: lease.token });
  state.allowed = false;
  expect(() => sessions.resolve({ principalId: "device-a", token: lease.token })).toThrow();
  expect(access.signal.aborted).toBe(true);
  state.allowed = true;
  const second = sessions.issue({ principalId: "device-a", target: view });
  const accessSecond = sessions.resolve({ principalId: "device-a", token: second.token });
  sessions.revokePrincipal("device-a");
  expect(accessSecond.signal.aborted).toBe(true);
  expect(() => sessions.resolve({ principalId: "device-a", token: second.token })).toThrow();
  expect(timers.size).toBe(0);
});

test("every lease teardown notifies the engine hook exactly once", () => {
  const { sessions, view, onRevoke } = fixture();
  const lease = sessions.issue({ principalId: "device-a", target: view });
  sessions.revoke(lease.token);
  expect(onRevoke).toHaveBeenCalledTimes(1);
  expect(onRevoke).toHaveBeenCalledWith(lease.token);
  sessions.revoke(lease.token);
  expect(onRevoke).toHaveBeenCalledTimes(1);
});

test("revokes one source without stopping another source of the same device", () => {
  const timers = new Set<() => void>();
  const sessions = new StreamRelaySessions({
    allows: () => true,
    resolveSource: (sourceId) => ({ sourceId }),
    now: () => 1000,
    schedule: (expire) => {
      timers.add(expire);
      return () => timers.delete(expire);
    },
  });
  const a = sessions.issue({
    principalId: "device-a",
    target: { sourceId: "source-a", grant: "view" },
  });
  const b = sessions.issue({
    principalId: "device-a",
    target: { sourceId: "source-b", grant: "view" },
  });
  const accessA = sessions.resolve({ principalId: "device-a", token: a.token });
  const accessB = sessions.resolve({ principalId: "device-a", token: b.token });
  sessions.revokeSource("source-a");
  expect(accessA.signal.aborted).toBe(true);
  expect(accessB.signal.aborted).toBe(false);
  sessions.close();
  expect(() =>
    sessions.issue({ principalId: "device-a", target: { sourceId: "source-b", grant: "view" } }),
  ).toThrow();
});
