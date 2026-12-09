import { EventEmitter } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer, type AddressInfo, type Server } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import {
  PairingSnapshot,
  closeTestSnapshots,
  enrollTest,
  verifiedTestIdentity,
} from "../../pairing/client-identity/testing.js";
import type { AttestedViewingRoute } from "../../remote-routes/remote-access-time/route.js";
import { PrivatePreviewHost } from "./host.js";

const target = { workspaceId: "app", scriptName: "web" };
const MINUTE = 60_000;
const ORDINARY = 5 * MINUTE;
const DIRECT_OWNER = 30 * MINUTE;

type Route = "local" | "direct" | "relay" | "rtc-lan" | "rtc-unknown" | "rtc-overlay" | "rtc-relay";

const cleanups: Array<() => Promise<void>> = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
});
afterEach(async () => {
  for (const cleanup of cleanups.splice(0)) await cleanup();
  vi.useRealTimers();
});

async function setup() {
  const home = await mkdtemp(path.join(tmpdir(), "amble-direct-owner-"));
  const app: Server = createServer((socket) => socket.end());
  await new Promise<void>((resolve) => app.listen(0, "127.0.0.1", resolve));
  const state = {
    owner: true,
    runtime: { port: (app.address() as AddressInfo).port, runtimeId: "first" },
  };
  const host = new PrivatePreviewHost({
    pairings: new PairingSnapshot(home),
    serverId: "host",
    home,
    resolve: () => state.runtime,
    isConfiguredService: async () => true,
    launch: async () => {},
    idleSettings: () => ({ localMinutes: 120, relayMinutes: 30 }),
    remote: {
      authenticate: async (credential) => credential,
      isActive: () => true,
      isOwnerDevice: () => state.owner,
    },
  });
  const paid = () =>
    host.entitlement.update({
      tier: "premium",
      expiresAt: new Date(Date.now() + 90_000).toISOString(),
      membershipExpiresAt: new Date(Date.now() + 24 * 60 * MINUTE).toISOString(),
    });
  cleanups.push(async () => {
    host.close();
    app.close();
    closeTestSnapshots();
    await rm(home, { recursive: true, force: true });
  });

  function send(route: Route, input: Record<string, unknown>) {
    // Relayed and unattested routes need a current paid lease; refresh it as the daemon does.
    paid();
    return new Promise<Record<string, unknown>>((resolve) => {
      const socket = Object.assign(new EventEmitter(), {
        send: async (raw: string) => {
          socket.emit("response", JSON.parse(raw));
          queueMicrotask(() => socket.close());
        },
        close: () => {
          socket.emit("close");
        },
      });
      socket.once("response", resolve);
      const binding = (attestedRoute: AttestedViewingRoute) => ({
        principalId: String(input.credential),
        target,
        attestedRoute,
      });
      if (route === "local") host.attachLocal(socket);
      else if (route === "direct") host.attachDirect(socket);
      else if (route === "relay") host.attach(socket);
      else if (route === "rtc-lan") host.attachRtcBound(socket, binding("lan"));
      else if (route === "rtc-unknown") host.attachRtcBound(socket, binding("unknown"));
      else if (route === "rtc-overlay") host.attachRtcBound(socket, binding("overlay"));
      else host.attachRtcBound(socket, { ...binding("relay"), transport: "relay" });
      socket.emit("message", JSON.stringify(input));
    });
  }

  /** A paired computer asking for a workspace app. */
  const owner = (route: Route, input: Record<string, unknown>, device = "laptop") =>
    send(route, { credential: device, remote: target, ...input });
  const open = async (route: Route, device?: string) => {
    const lease = await owner(route, { type: "lyre.preview.open" }, device);
    expect(lease.token).toEqual(expect.any(String));
    return lease as { token: string; expiresAt: number };
  };
  const poll = (route: Route, token: string, device?: string) =>
    owner(route, { type: "lyre.preview.status", token, renewLease: true }, device);

  /** Let time pass while the account's paid plan stays current. */
  const pass = async (ms: number) => {
    for (let left = ms; left > 0; left -= MINUTE) {
      paid();
      await vi.advanceTimersByTimeAsync(Math.min(left, MINUTE));
    }
  };

  return { host, state, send, owner, open, poll, paid, pass };
}

const remaining = (reply: Record<string, unknown>) => Number(reply.expiresAt) - Date.now();

describe("which leases get the direct Owner window", () => {
  test.each(["local", "direct", "rtc-lan"] as const)("%s is direct", async (route) => {
    const f = await setup();
    expect(remaining(await f.open(route))).toBe(DIRECT_OWNER);
  });

  test.each(["relay", "rtc-unknown", "rtc-overlay", "rtc-relay"] as const)(
    "%s keeps the ordinary lease",
    async (route) => {
      const f = await setup();
      expect(remaining(await f.open(route))).toBe(ORDINARY);
    },
  );

  test("a device that is not the Owner's keeps the ordinary lease on a direct route", async () => {
    const f = await setup();
    f.state.owner = false;
    expect(remaining(await f.open("direct"))).toBe(ORDINARY);
  });

  test("an app-only invitation keeps the ordinary lease on a direct route", async () => {
    const f = await setup();
    const grant = enrollTest(f.host.access, f.host.access.approve("phone", target, "attach-only"));
    const lease = await f.send("direct", {
      type: "lyre.preview.open",
      credential: grant.credential,
    });
    expect(remaining(lease)).toBe(ORDINARY);
  });

  test("team access keeps the ordinary lease on a direct route", async () => {
    const f = await setup();
    f.paid();
    const team = f.host.teams.createTeam({
      name: "Crew",
      expiresInMs: 60 * MINUTE,
      targets: [target],
      streamSourceId: "unity-my-game",
    });
    const invitation = f.host.teams.createInvitation(team.id);
    const joined = f.host.teams.redeemAll(
      invitation.code,
      verifiedTestIdentity(invitation.code, "preview.enroll"),
    );
    const lease = await f.send("direct", {
      type: "lyre.preview.open",
      credential: joined.devices[0]!.credential,
    });
    expect(remaining(lease)).toBe(ORDINARY);
  });
});

describe("what keeps a lease alive", () => {
  test("a direct Owner lease stays while polled and ends after 30 silent minutes", async () => {
    const f = await setup();
    const lease = await f.open("direct");
    for (let step = 0; step < 12; step++) {
      await vi.advanceTimersByTimeAsync(29 * MINUTE);
      const status = await f.poll("direct", lease.token);
      expect(status.active).toBe(true);
      expect(remaining(status)).toBe(DIRECT_OWNER);
    }
    await vi.advanceTimersByTimeAsync(DIRECT_OWNER);
    expect(f.host.activeSessionCount()).toBe(0);
    expect((await f.poll("direct", lease.token)).code).toBe("PREVIEW_ACCESS_DENIED");
  });

  test("a relayed lease still renews and lapses on the five minute window", async () => {
    const f = await setup();
    const lease = await f.open("relay");
    await f.pass(100_000);
    expect((await f.poll("relay", lease.token)).expiresAt).toBe(lease.expiresAt);
    await f.pass(60_000);
    expect(remaining(await f.poll("relay", lease.token))).toBe(ORDINARY);
    await f.pass(ORDINARY);
    expect(f.host.activeSessionCount()).toBe(0);
  });

  test("a downgraded device falls back to the ordinary window at its next renewal", async () => {
    const f = await setup();
    const lease = await f.open("direct");
    f.state.owner = false;
    expect(remaining(await f.poll("direct", lease.token))).toBe(ORDINARY);
    // Regaining Owner rights does not lengthen this lease again.
    f.state.owner = true;
    await vi.advanceTimersByTimeAsync(160_000);
    expect(remaining(await f.poll("direct", lease.token))).toBe(ORDINARY);
    await vi.advanceTimersByTimeAsync(ORDINARY);
    expect(f.host.activeSessionCount()).toBe(0);
  });
});

describe("a direct token stays on its route", () => {
  test.each(["local", "relay", "rtc-lan", "rtc-unknown", "rtc-relay"] as const)(
    "replay over %s is denied",
    async (route) => {
      const f = await setup();
      const lease = await f.open("direct");
      expect((await f.poll(route, lease.token)).code).toBe("PREVIEW_ACCESS_DENIED");
      expect((await f.poll("direct", lease.token)).active).toBe(true);
    },
  );

  test("another device cannot use it", async () => {
    const f = await setup();
    const lease = await f.open("direct");
    expect((await f.poll("direct", lease.token, "tablet")).code).toBe("PREVIEW_ACCESS_DENIED");
  });
});

describe("what ends a direct lease at once", () => {
  test("revoking the device, without touching other devices or relayed leases", async () => {
    const f = await setup();
    const direct = await f.open("direct");
    const relayed = await f.open("relay");
    const other = await f.open("direct", "tablet");
    f.host.revokeDirectOwnerSessions("laptop");
    expect(f.host.activeSessionCount()).toBe(2);
    expect((await f.poll("direct", direct.token)).code).toBe("PREVIEW_ACCESS_DENIED");
    expect((await f.poll("relay", relayed.token)).active).toBe(true);
    expect((await f.poll("direct", other.token, "tablet")).active).toBe(true);
  });

  test("a replaced runtime, leaving a relayed lease to its next request", async () => {
    const f = await setup();
    const direct = await f.open("direct");
    const relayed = await f.open("relay");
    f.host.runtimeChanged(target);
    expect(f.host.activeSessionCount()).toBe(2);
    f.state.runtime = { ...f.state.runtime, runtimeId: "second" };
    f.host.runtimeChanged(target);
    expect(f.host.activeSessionCount()).toBe(1);
    expect((await f.poll("direct", direct.token)).code).toBe("PREVIEW_ACCESS_DENIED");
    expect((await f.poll("relay", relayed.token)).code).toBe("PREVIEW_ACCESS_DENIED");
  });

  test("withdrawing the direct listener", async () => {
    const f = await setup();
    const direct = await f.open("direct");
    f.host.revokeDirectSessions();
    expect(f.host.activeSessionCount()).toBe(0);
    f.host.enableDirectSessions();
    expect((await f.poll("direct", direct.token)).code).toBe("PREVIEW_ACCESS_DENIED");
  });

  test("closing the viewer", async () => {
    const f = await setup();
    const direct = await f.open("direct");
    await f.owner("direct", { type: "lyre.preview.close", token: direct.token });
    expect(f.host.activeSessionCount()).toBe(0);
  });
});
