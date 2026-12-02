import { describe, expect, it } from "vitest";
import { createPeerConnectionStore } from "./consent-store.js";

describe("createPeerConnectionStore", () => {
  it("defaults to no connection and fails closed", () => {
    const store = createPeerConnectionStore({ now: () => 1_000 });
    expect(store.get("peer-1")).toBeNull();
    expect(store.list()).toEqual([]);
  });

  it("opens a pending record that never authorizes", () => {
    const store = createPeerConnectionStore({ now: () => 1_000 });
    const record = store.open({ peerServerId: "peer-1", displayName: "Laptop" });
    expect(record).toEqual({
      peerServerId: "peer-1",
      displayName: "Laptop",
      state: "pending",
      scope: "presence.read",
      requestedAt: 1_000,
    });
    expect(store.get("peer-1")).toBeNull();
    expect(store.list()).toHaveLength(1);
  });

  it("accepts a pending record and grants coordinate.claim", () => {
    let now = 1_000;
    const store = createPeerConnectionStore({ now: () => now });
    store.open({ peerServerId: "peer-1" });
    now = 2_000;

    const connected = store.accept("peer-1");
    expect(connected).toEqual({
      peerServerId: "peer-1",
      state: "connected",
      scope: "coordinate.claim",
      requestedAt: 1_000,
      connectedAt: 2_000,
    });
    expect(store.get("peer-1")).toEqual(connected);
  });

  it("fails closed when accepting an unknown peer", () => {
    const store = createPeerConnectionStore({ now: () => 1_000 });
    expect(store.accept("missing")).toBeNull();
    expect(store.get("missing")).toBeNull();
  });

  it("opens idempotently for an already-connected peer", () => {
    let now = 1_000;
    const store = createPeerConnectionStore({ now: () => now });
    store.open({ peerServerId: "peer-1", displayName: "Laptop" });
    const connected = store.accept("peer-1");
    now = 2_000;

    const reopened = store.open({ peerServerId: "peer-1", displayName: "Renamed" });
    expect(reopened).toEqual(connected);
    expect(store.get("peer-1")).toEqual(connected);
  });

  it("updates the display name of a pending record but keeps requestedAt", () => {
    let now = 1_000;
    const store = createPeerConnectionStore({ now: () => now });
    store.open({ peerServerId: "peer-1", displayName: "First" });
    now = 5_000;
    const reopened = store.open({ peerServerId: "peer-1", displayName: "Second" });
    expect(reopened).toMatchObject({ displayName: "Second", requestedAt: 1_000, state: "pending" });
  });

  it("declines only a pending record", () => {
    const store = createPeerConnectionStore({ now: () => 1_000 });
    store.open({ peerServerId: "pending" });
    store.open({ peerServerId: "connected" });
    store.accept("connected");

    expect(store.decline("pending")).toBe(true);
    expect(store.decline("connected")).toBe(false);
    expect(store.decline("missing")).toBe(false);
    expect(store.get("connected")).not.toBeNull();
  });

  it("removes any record and reports whether one existed", () => {
    const store = createPeerConnectionStore({ now: () => 1_000 });
    store.open({ peerServerId: "pending" });
    store.open({ peerServerId: "connected" });
    store.accept("connected");

    expect(store.remove("pending")).toBe(true);
    expect(store.remove("connected")).toBe(true);
    expect(store.remove("connected")).toBe(false);
    expect(store.list()).toEqual([]);
  });

  it("deep-copies snapshots so later mutations do not leak", () => {
    const store = createPeerConnectionStore({ now: () => 1_000 });
    store.open({ peerServerId: "peer-1", displayName: "Laptop" });
    const snapshot = store.toSnapshot();
    expect(snapshot).toEqual({
      version: 2,
      connections: [
        {
          peerServerId: "peer-1",
          displayName: "Laptop",
          state: "pending",
          scope: "presence.read",
          requestedAt: 1_000,
        },
      ],
    });
    snapshot.connections[0]!.displayName = "Mutated";
    expect(store.list()[0]!.displayName).toBe("Laptop");
  });

  it("skips malformed initial entries", () => {
    const store = createPeerConnectionStore({
      now: () => 1_000,
      initial: [
        { peerServerId: "good", state: "connected", scope: "coordinate.claim", requestedAt: 1 },
        { peerServerId: "", state: "connected", scope: "coordinate.claim", requestedAt: 1 },
      ],
    });
    expect(store.list().map((record) => record.peerServerId)).toEqual(["good"]);
  });

  it("reports every mutation to onChange", () => {
    const snapshots: string[][] = [];
    const store = createPeerConnectionStore({
      now: () => 1_000,
      onChange: (connections) => snapshots.push(connections.map((record) => record.peerServerId)),
    });
    store.open({ peerServerId: "peer-1" });
    store.accept("peer-1");
    store.remove("peer-1");
    expect(snapshots).toEqual([["peer-1"], ["peer-1"], []]);
  });
});
