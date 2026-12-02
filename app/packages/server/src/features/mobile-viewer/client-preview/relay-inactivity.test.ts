import { expect, test, vi } from "vitest";
import { PreviewSessions } from "./sessions.js";

function fixture() {
  let now = 1000;
  let allowed = true;
  let runtime = { runtimeId: "r1", port: 3000 };
  let accepting = true;
  const changed = vi.fn(() => accepting);
  const target = { workspaceId: "w", scriptName: "app" };
  const sessions = new PreviewSessions({
    allows: () => allowed,
    resolve: () => runtime,
    now: () => now,
    schedule: () => () => {},
    onChanged: changed,
  });
  const open = (principalId: string, inactivityRoute: "local" | "relay" | "unknown") =>
    sessions.issue({ principalId, target, inactivityRoute });
  return {
    sessions,
    target,
    changed,
    open,
    advance: (ms: number) => {
      now += ms;
    },
    deny: () => {
      allowed = false;
    },
    replace: () => {
      runtime = { ...runtime, runtimeId: "r2" };
    },
    retire: () => {
      accepting = false;
    },
  };
}
test("authorized exact-runtime Local leases dominate Relay without changing lease expiry", () => {
  const f = fixture();
  const relay = f.open("relay", "relay");
  const local = f.open("local", "local");
  expect(local.expiresAt).toBe(301000);
  expect(f.sessions.inactivityRoute(f.target, "r1")).toBe("local");
  expect(f.sessions.inactivityRoute({ ...f.target, workspaceId: "other" }, "r1")).toBe("unknown");
  expect(f.sessions.inactivityRoute(f.target, "r2")).toBe("unknown");
  f.sessions.revoke(local.token);
  expect(f.sessions.inactivityRoute(f.target, "r1")).toBe("relay");
  f.sessions.revoke(relay.token);
  expect(f.sessions.inactivityRoute(f.target, "r1")).toBe("unknown");
  expect(f.changed).toHaveBeenCalledTimes(4);
  f.sessions.close();
});
test.each(["expiry", "revocation", "replacement"])(
  "%s removes a Local contributor's eligibility",
  (change) => {
    const f = fixture();
    f.open("local", "local");
    if (change === "expiry") f.advance(300000);
    else if (change === "revocation") f.deny();
    else f.replace();
    expect(f.sessions.inactivityRoute(f.target, "r1")).toBe("unknown");
    f.sessions.close();
  },
);
test("unknown route grants no Local protection; an already-retiring runtime refuses a new lease", () => {
  const f = fixture();
  f.open("rtc", "unknown");
  expect(f.sessions.inactivityRoute(f.target, "r1")).toBe("unknown");
  f.retire();
  expect(() => f.open("local", "local")).toThrow("Preview access is unavailable");
  expect(f.sessions.inactivityRoute(f.target, "r1")).toBe("unknown");
  f.sessions.close();
});

test("metadata observations neither extend nor revive a lease, including Local", () => {
  const f = fixture();
  const local = f.open("local", "local");
  f.advance(299999);
  expect(f.sessions.inactivityRoute(f.target, "r1")).toBe("local");
  f.advance(1);
  expect(f.sessions.inactivityRoute(f.target, "r1")).toBe("unknown");
  expect(() =>
    f.sessions.resolve({ principalId: "local", token: local.token, target: f.target }),
  ).toThrow();
  f.sessions.close();
});
