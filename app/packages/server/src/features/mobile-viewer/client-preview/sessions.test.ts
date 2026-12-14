import { expect, test } from "vitest";
import { PreviewSessions, type PreviewRuntime } from "./sessions.js";

test("remote time guards expire only their own lease and retain an actionable authenticated denial", () => {
  const { sessions, input, state } = fixture();
  const one = sessions.issue(input);
  const other = sessions.issue(input);
  const signal = sessions.resolve({ ...input, token: one.token }).signal;
  sessions.restrict(one.token, () => sessions.viewingActive(one.token));
  state.now += 1000;
  sessions.resolve({ ...input, token: one.token });
  expect(sessions.viewingActive(one.token)).toBe(true);
  state.now += 15_000;
  expect(() => sessions.resolve({ ...input, token: one.token })).toThrow("PREVIEW_PAID_REQUIRED");
  expect(signal.aborted).toBe(true);
  expect(() => sessions.renew({ ...input, token: one.token })).toThrow("PREVIEW_PAID_REQUIRED");
  expect(() => sessions.resolve({ ...input, principalId: "other", token: one.token })).toThrow(
    "Preview access is unavailable",
  );
  expect(sessions.resolve({ ...input, token: other.token }).signal.aborted).toBe(false);
  sessions.close();
});

test("renewal retains live stream authority, replaces one timer, and ignores a stale expiry callback", () => {
  const { sessions, input, state, timers } = fixture();
  const lease = sessions.issue(input);
  const signal = sessions.resolve({ ...input, token: lease.token }).signal;
  const stale = [...timers][0]!;
  state.now += 240_000;
  const expiresAt = sessions.renew({ ...input, token: lease.token });
  expect(expiresAt).toBe(state.now + 300_000);
  expect(timers.size).toBe(1);
  stale();
  expect(signal.aborted).toBe(false);
  expect(sessions.resolve({ ...input, token: lease.token }).signal).toBe(signal);
  state.now = expiresAt;
  expect(() => sessions.renew({ ...input, token: lease.token })).toThrow();
  expect(signal.aborted).toBe(true);
  expect(timers.size).toBe(0);
});

test("reports why a lease ended without naming the viewer", () => {
  const ended: unknown[] = [];
  const { sessions, input, state } = fixture((end) => ended.push(end));
  sessions.issue(input);
  state.now += 300_000;
  sessions.issue(input);
  expect(ended).toEqual([
    {
      reason: "lease_expired",
      route: "unknown",
      target: input.target,
      ageMs: 300_000,
      silentMs: 300_000,
    },
  ]);
  sessions.close();
});

test.each(["wrong-principal", "wrong-target", "revoked", "replaced-runtime", "stopped", "expired"])(
  "renewal rejects %s authority",
  (reason) => {
    const { sessions, input, state } = fixture();
    const lease = sessions.issue(input);
    const request = { ...input, token: lease.token };
    if (reason === "wrong-principal") request.principalId = "other";
    if (reason === "wrong-target") request.target = { ...input.target, scriptName: "other" };
    if (reason === "revoked") state.allowed = false;
    if (reason === "replaced-runtime") state.runtime = { port: 3000, runtimeId: "other" };
    if (reason === "stopped") state.runtime = null;
    if (reason === "expired") state.now = lease.expiresAt;
    expect(() => sessions.renew(request)).toThrow();
    sessions.close();
  },
);

function fixture(onEnded?: (end: unknown) => void) {
  const state = {
    allowed: true,
    now: 1000,
    runtime: { port: 3000, runtimeId: "process-1" } as PreviewRuntime | null,
  };
  const timers = new Set<() => void>();
  const sessions = new PreviewSessions({
    allows: () => state.allowed,
    resolve: () => state.runtime,
    now: () => state.now,
    onEnded,
    schedule: (expire) => {
      timers.add(expire);
      return () => {
        timers.delete(expire);
      };
    },
  });
  const input = {
    principalId: "device-a",
    target: { workspaceId: "workspace-a", scriptName: "web" },
  };
  return { state, timers, sessions, input };
}

test("denies unauthorized or stopped services without allocating a lease", () => {
  const { state, sessions, input, timers } = fixture();
  state.allowed = false;
  expect(() => sessions.issue(input)).toThrow("Preview access is unavailable");
  state.allowed = true;
  state.runtime = null;
  expect(() => sessions.issue(input)).toThrow("Preview access is unavailable");
  expect(timers.size).toBe(0);
});

test("report references are noncredentials and exact lease-lifetime projections", () => {
  const { state, sessions, input, timers } = fixture();
  const first = sessions.issue(input);
  const scope = { ...input, token: first.token };
  const report = sessions.reportContext(scope);
  expect(report).toEqual({
    version: 1,
    previewSession: expect.stringMatching(/^[a-f0-9]{32}$/),
    observedAt: state.now,
    build: { state: "unknown" },
  });
  expect(report.previewSession).not.toBe(first.token);
  expect(() => sessions.resolve({ ...scope, token: report.previewSession })).toThrow();
  expect(() => sessions.reportContext({ ...scope, principalId: "foreign" })).toThrow();
  expect(() =>
    sessions.reportContext({ ...scope, target: { ...input.target, scriptName: "sibling" } }),
  ).toThrow();
  const second = sessions.issue(input);
  expect(sessions.reportContext({ ...input, token: second.token }).previewSession).not.toBe(
    report.previewSession,
  );
  state.now++;
  expect(sessions.reportContext(scope)).toEqual({ ...report, observedAt: state.now });
  sessions.revoke(first.token);
  expect(() => sessions.reportContext(scope)).toThrow();
  sessions.close();
  expect(timers.size).toBe(0);
  expect(() => sessions.reportContext({ ...input, token: second.token })).toThrow();
});

test.each(["expiry", "access", "process", "port"] as const)(
  "report context retires on %s",
  (cause) => {
    const { state, sessions, input } = fixture();
    const lease = sessions.issue(input);
    const scope = { ...input, token: lease.token };
    const signal = sessions.resolve(scope).signal;
    if (cause === "expiry") state.now = lease.expiresAt;
    if (cause === "access") state.allowed = false;
    if (cause === "process") state.runtime = { port: 3000, runtimeId: "replacement" };
    if (cause === "port") state.runtime = { port: 3001, runtimeId: "process-1" };
    expect(() => sessions.reportContext(scope)).toThrow();
    expect(signal.aborted).toBe(true);
    sessions.close();
  },
);

test("binds an opaque lease to its viewer and the exact running process", () => {
  const { state, sessions, input } = fixture();
  const lease = sessions.issue(input);
  expect(lease.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  expect(lease.expiresAt).toBe(301000);
  const access = sessions.resolve({ principalId: input.principalId, token: lease.token });
  expect(access.port).toBe(3000);
  expect(() => sessions.resolve({ principalId: "device-b", token: lease.token })).toThrow();
  expect(access.signal.aborted).toBe(false);
  state.runtime = { port: 3000, runtimeId: "process-2" };
  expect(() => sessions.resolve({ principalId: input.principalId, token: lease.token })).toThrow();
  expect(access.signal.aborted).toBe(true);
});

test("expiry aborts active access and releases the owned timer", () => {
  const { sessions, input, timers } = fixture();
  const lease = sessions.issue(input);
  const access = sessions.resolve({ principalId: input.principalId, token: lease.token });
  for (const expire of timers) expire();
  expect(access.signal.aborted).toBe(true);
  expect(timers.size).toBe(0);
  expect(() => sessions.resolve({ principalId: input.principalId, token: lease.token })).toThrow();
});

test("revokes one viewer without stopping another viewer of the same app", () => {
  const { sessions, input, timers } = fixture();
  const first = sessions.issue(input);
  const second = sessions.issue({ ...input, principalId: "device-b" });
  const a = sessions.resolve({ principalId: input.principalId, token: first.token });
  const b = sessions.resolve({ principalId: "device-b", token: second.token });
  sessions.revokePrincipal(input.principalId);
  expect(a.signal.aborted).toBe(true);
  expect(b.signal.aborted).toBe(false);
  sessions.revokeTarget(input.target);
  expect(b.signal.aborted).toBe(true);
  expect(timers.size).toBe(0);
});

test("reports the remaining lease count so a shared instance closes only at zero", () => {
  const state = { runtime: { port: 3000, runtimeId: "process-1" } as PreviewRuntime | null };
  const revocations: Array<{ principalId: string; remaining: number }> = [];
  const sessions = new PreviewSessions({
    allows: () => true,
    resolve: () => state.runtime,
    now: () => 1000,
    schedule: () => () => {},
    onRevoke: (principalId, _target, remaining) => revocations.push({ principalId, remaining }),
  });
  const input = { principalId: "device-a", target: { workspaceId: "w", scriptName: "web" } };
  const first = sessions.issue(input);
  const second = sessions.issue(input);
  sessions.revoke(first.token);
  sessions.revoke(second.token);
  expect(revocations).toEqual([
    { principalId: "device-a", remaining: 1 },
    { principalId: "device-a", remaining: 0 },
  ]);
});

test("rechecks changed authority and shuts down without leaving leases", () => {
  const { state, sessions, input, timers } = fixture();
  const lease = sessions.issue(input);
  const access = sessions.resolve({ principalId: input.principalId, token: lease.token });
  state.allowed = false;
  expect(() => sessions.resolve({ principalId: input.principalId, token: lease.token })).toThrow();
  expect(access.signal.aborted).toBe(true);
  sessions.close();
  expect(timers.size).toBe(0);
  expect(() => sessions.issue(input)).toThrow();
});

test("activity counts retain admitted leases until expiry, revocation or close", () => {
  const { sessions, input, state, timers } = fixture();
  try {
    expect(sessions.activeCount()).toBe(0);
    state.allowed = false;
    expect(() => sessions.issue(input)).toThrow("Preview access is unavailable");
    expect(sessions.activeCount()).toBe(0);
    state.allowed = true;
    const first = sessions.issue(input);
    const second = sessions.issue(input);
    expect(sessions.activeCount()).toBe(2);
    sessions.revoke(first.token);
    expect(sessions.activeCount()).toBe(1);
    state.now = second.expiresAt;
    for (const expire of timers) expire();
    expect(sessions.activeCount()).toBe(0);
    sessions.issue(input);
    expect(sessions.activeCount()).toBe(1);
    sessions.revokeAll();
    expect(sessions.activeCount()).toBe(0);
    sessions.issue(input);
    sessions.close();
    expect(sessions.activeCount()).toBe(0);
    expect(() => sessions.issue(input)).toThrow("Preview access is unavailable");
    expect(sessions.activeCount()).toBe(0);
  } finally {
    sessions.close();
  }
});
