import { expect, test } from "vitest";
import {
  TIER_LIMITS,
  type TierId,
  type TierLimits,
} from "../../account-billing/entitlements/tier-limits.js";
import { PreviewClientCapacity } from "./client-capacity.js";
import { PreviewSessions } from "./sessions.js";

const limits = (previewClients: number, tierId: TierId = "free"): TierLimits => ({
  ...TIER_LIMITS[tierId],
  previewClients,
});

function fixture(previewClients = 3, tierId: TierId = "free") {
  let now = 0;
  const capacity = new PreviewClientCapacity(() => limits(previewClients, tierId));
  const sessions = new PreviewSessions({
    allows: (id) => id !== "denied",
    resolve: () => ({ port: 12345, runtimeId: "fixture" }),
    now: () => now,
    schedule: () => () => {},
    reserveClient: (id) => capacity.reserve(id),
  });
  const open = (principalId: string, workspaceId = "project") =>
    sessions.issue({ principalId, target: { workspaceId, scriptName: "web" } });
  return {
    sessions,
    capacity,
    open,
    advance: () => {
      now += 300000;
    },
  };
}

test("a throwing accounting cleanup cannot interrupt security revocation", () => {
  const sessions = new PreviewSessions({
    allows: () => true,
    resolve: () => ({ port: 12345, runtimeId: "fixture" }),
    now: () => 0,
    schedule: () => () => {},
    reserveClient: () => () => {
      throw new Error("accounting failed");
    },
  });
  const target = { workspaceId: "project", scriptName: "web" };
  const leases = ["one", "two"].map((principalId) => {
    const lease = sessions.issue({ principalId, target });
    return sessions.resolve({ principalId, token: lease.token }).signal;
  });
  expect(() => sessions.close()).not.toThrow();
  expect(leases.every((signal) => signal.aborted)).toBe(true);
});

test.each([3, 10] as const)("lease adapter enforces %s identities across projects", (limit) => {
  const f = fixture(limit);
  try {
    for (let i = 0; i < limit; i++) f.open(`client-${i}`, `project-${i}`);
    expect(() => f.open("extra")).toThrow("PREVIEW_CLIENT_LIMIT");
    f.open("client-0", "another-project");
    expect(f.capacity.activeClients).toBe(limit);
    f.sessions.revokePrincipal("client-0");
    f.open("extra");
    expect(f.capacity.activeClients).toBe(limit);
  } finally {
    f.sessions.close();
  }
  expect(f.capacity.activeClients).toBe(0);
});

test("closing one lease preserves the sibling lease reservation and valid access", () => {
  const f = fixture();
  try {
    const first = f.open("one");
    const sibling = f.open("one", "second-project");
    f.open("two");
    f.open("three");
    f.sessions.revoke(first.token);
    f.sessions.revoke(first.token);
    expect(() => f.open("four")).toThrow("PREVIEW_CLIENT_LIMIT");
    expect(f.sessions.resolve({ principalId: "one", token: sibling.token }).port).toBe(12345);
    f.sessions.revoke(sibling.token);
    f.open("four");
  } finally {
    f.sessions.close();
  }
});

test("expiry releases slots even before a delayed expiry callback runs", () => {
  const f = fixture();
  try {
    const expired = f.open("one");
    f.open("two");
    f.open("three");
    f.advance();
    f.open("four");
    expect(f.capacity.activeClients).toBe(1);
    expect(() => f.sessions.resolve({ principalId: "one", token: expired.token })).toThrow();
  } finally {
    f.sessions.close();
  }
});

test("authorization denial never reserves and target invalidation releases its last clients", () => {
  const f = fixture();
  try {
    expect(() => f.open("denied")).toThrow();
    expect(f.capacity.activeClients).toBe(0);
    f.open("one");
    f.open("two", "other");
    f.sessions.revokeTarget({ workspaceId: "project", scriptName: "web" });
    expect(f.capacity.activeClients).toBe(1);
  } finally {
    f.sessions.close();
  }
});

test("scheduler failure rolls back the reservation", () => {
  const capacity = new PreviewClientCapacity(() => limits(3));
  const sessions = new PreviewSessions({
    allows: () => true,
    resolve: () => ({ port: 12345, runtimeId: "fixture" }),
    now: () => 0,
    schedule: () => {
      throw new Error("schedule failed");
    },
    reserveClient: (id) => capacity.reserve(id),
  });
  expect(() =>
    sessions.issue({ principalId: "one", target: { workspaceId: "project", scriptName: "web" } }),
  ).toThrow("schedule failed");
  expect(capacity.activeClients).toBe(0);
  sessions.close();
});
