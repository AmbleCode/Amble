import { describe, expect, it } from "vitest";
import {
  acceptConnection,
  declineConnection,
  listAudit,
  listConnections,
  openConnection,
  removeConnection,
} from "./consent-handshake.js";
import { acquireClaim } from "./claims-handshake.js";
import { createPeerRuntime } from "./runtime.js";

const repoKey = { host: "github.com", owner: "o", name: "r" };

function runtimeAt(now: number) {
  return createPeerRuntime({ now: () => now });
}

describe("openConnection / acceptConnection", () => {
  it("records a pending request, then grants coordinate.claim on accept", () => {
    const runtime = runtimeAt(1_000);
    const opened = openConnection(runtime, { peerServerId: "peer-1", displayName: "Laptop" });
    expect(opened).toMatchObject({ state: "pending", requestedAt: 1_000 });
    expect(runtime.connections.get("peer-1")).toBeNull();

    const result = acceptConnection(runtime, { peerServerId: "peer-1" });
    expect(result.accepted).toBe(true);
    expect(result.connection).toMatchObject({
      peerServerId: "peer-1",
      state: "connected",
      scope: "coordinate.claim",
      connectedAt: 1_000,
    });
    expect(runtime.connections.get("peer-1")).toEqual(result.connection);
    expect(listAudit(runtime, {}).map((event) => event.event)).toEqual([
      "connection.requested",
      "connection.accepted",
    ]);
  });

  it("fails closed when accepting an unknown request and audits the decline", () => {
    const runtime = runtimeAt(1_000);
    const result = acceptConnection(runtime, { peerServerId: "peer-1" });
    expect(result).toEqual({ accepted: false });
    expect(runtime.connections.get("peer-1")).toBeNull();
    expect(listAudit(runtime, {})).toEqual([
      expect.objectContaining({
        event: "connection.declined",
        peerServerId: "peer-1",
        reason: "unknown-request",
      }),
    ]);
  });
});

describe("declineConnection", () => {
  it("removes a pending request and audits the decline without a reason", () => {
    const runtime = runtimeAt(1_000);
    openConnection(runtime, { peerServerId: "peer-1" });

    expect(declineConnection(runtime, { peerServerId: "peer-1" })).toEqual({ declined: true });
    expect(runtime.connections.list()).toEqual([]);
    expect(listAudit(runtime, {}).at(-1)).toMatchObject({ event: "connection.declined" });
    expect(listAudit(runtime, {}).at(-1)?.reason).toBeUndefined();
  });

  it("reports a non-pending peer as not declined", () => {
    const runtime = runtimeAt(1_000);
    expect(declineConnection(runtime, { peerServerId: "missing" })).toEqual({ declined: false });
    expect(listAudit(runtime, {}).at(-1)).toMatchObject({
      event: "connection.declined",
      reason: "not-pending",
    });
  });
});

describe("removeConnection", () => {
  it("drops the record, releases the peer's claims and audits both", () => {
    const runtime = runtimeAt(1_000);
    openConnection(runtime, { peerServerId: "peer-1" });
    acceptConnection(runtime, { peerServerId: "peer-1" });
    const acquired = acquireClaim(runtime, {
      peerServerId: "peer-1",
      repoKey,
      branch: "main",
      paths: ["src/a.ts"],
      ttlMs: 60_000,
    });
    expect(acquired.status).toBe("acquired");

    expect(removeConnection(runtime, { peerServerId: "peer-1" })).toEqual({ removed: true });
    expect(runtime.connections.get("peer-1")).toBeNull();
    expect(runtime.claims.list()).toEqual([]);

    const events = listAudit(runtime, { peerServerId: "peer-1" }).map((event) => event.event);
    expect(events).toContain("claim.released");
    expect(events.at(-1)).toBe("connection.removed");
    expect(
      listAudit(runtime, { peerServerId: "peer-1" }).find(
        (event) => event.event === "claim.released",
      )?.reason,
    ).toBe("connection-removed");
  });

  it("reports an unknown peer as not removed", () => {
    const runtime = runtimeAt(1_000);
    expect(removeConnection(runtime, { peerServerId: "missing" })).toEqual({ removed: false });
  });
});

describe("listConnections", () => {
  it("lists all records and filters by peer without auditing", () => {
    const runtime = runtimeAt(1_000);
    openConnection(runtime, { peerServerId: "peer-1" });
    openConnection(runtime, { peerServerId: "peer-2" });
    const before = runtime.audit.list().length;

    expect(listConnections(runtime, {})).toHaveLength(2);
    expect(listConnections(runtime, { peerServerId: "peer-1" })).toHaveLength(1);
    expect(runtime.audit.list()).toHaveLength(before);
  });
});

describe("listAudit", () => {
  function seeded() {
    const runtime = runtimeAt(1_000);
    openConnection(runtime, { peerServerId: "peer-1" });
    acceptConnection(runtime, { peerServerId: "peer-1" });
    openConnection(runtime, { peerServerId: "peer-2" });
    acceptConnection(runtime, { peerServerId: "peer-2" });
    return runtime;
  }

  it("filters events by peer server id", () => {
    const runtime = seeded();
    const events = listAudit(runtime, { peerServerId: "peer-1" });
    expect(events.map((event) => event.event)).toEqual([
      "connection.requested",
      "connection.accepted",
    ]);
    expect(events.every((event) => event.peerServerId === "peer-1")).toBe(true);
  });

  it("applies the limit after filtering", () => {
    const runtime = seeded();
    const all = listAudit(runtime, {});
    expect(all).toHaveLength(4);
    expect(listAudit(runtime, { limit: 1 })).toEqual([all[0]]);
    expect(listAudit(runtime, { peerServerId: "peer-2", limit: 1 })).toEqual([
      expect.objectContaining({ peerServerId: "peer-2", event: "connection.requested" }),
    ]);
  });
});
