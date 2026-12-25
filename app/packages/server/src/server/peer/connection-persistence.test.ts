import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadPeerConnections, savePeerConnections } from "./consent-persistence.js";
import { createPeerRuntime } from "./runtime.js";
import type { PeerConnectionRecord } from "./consent-store.js";
import { createTempDirSync, removeTempDirSync } from "../../test-utils/temp-dir.js";

const tempDirs: string[] = [];
function connectionFile(): string {
  const dir = createTempDirSync("paseo-peer-connection-", { cleanup: "manual" });
  tempDirs.push(dir);
  return path.join(dir, "peer-consent.json");
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) removeTempDirSync(dir);
});

const record: PeerConnectionRecord = {
  peerServerId: "peer-1",
  state: "connected",
  scope: "coordinate.claim",
  requestedAt: 1_000,
  connectedAt: 1_000,
};

describe("connection persistence", () => {
  it("round-trips version 2 records", () => {
    const file = connectionFile();
    savePeerConnections(file, [record]);
    expect(JSON.parse(readFileSync(file, "utf8"))).toMatchObject({ version: 2 });
    expect(loadPeerConnections(file, () => 1_000)).toEqual([record]);
  });

  it("migrates unexpired version 1 consent records to connected", () => {
    const file = connectionFile();
    writeFileSync(
      file,
      JSON.stringify({
        version: 1,
        records: [
          { peerServerId: "live", scope: "presence.read", expiresAt: 9_000 },
          { peerServerId: "stale", scope: "presence.read", expiresAt: 500 },
        ],
      }),
      "utf8",
    );
    expect(loadPeerConnections(file, () => 1_000)).toEqual([
      {
        peerServerId: "live",
        state: "connected",
        scope: "presence.read",
        requestedAt: 1_000,
        connectedAt: 1_000,
      },
    ]);
  });

  it("fails closed on a missing or malformed file", () => {
    const file = connectionFile();
    expect(loadPeerConnections(file, () => 1_000)).toEqual([]);
    writeFileSync(file, "{ not json", "utf8");
    expect(loadPeerConnections(file, () => 1_000)).toEqual([]);
    writeFileSync(
      file,
      JSON.stringify({ version: 1, records: [{ peerServerId: "peer-1" }] }),
      "utf8",
    );
    expect(loadPeerConnections(file, () => 1_000)).toEqual([]);
    writeFileSync(
      file,
      JSON.stringify({
        version: 2,
        connections: [{ peerServerId: "peer-1", state: "bogus", scope: "coordinate.claim" }],
      }),
      "utf8",
    );
    expect(loadPeerConnections(file, () => 1_000)).toEqual([]);
  });

  it("skips malformed version 2 entries but keeps valid ones", () => {
    const file = connectionFile();
    writeFileSync(
      file,
      JSON.stringify({
        version: 2,
        connections: [record, { peerServerId: "bad", state: "pending" }],
      }),
      "utf8",
    );
    expect(loadPeerConnections(file, () => 1_000)).toEqual([record]);
  });

  it("persists open, accept and remove through createPeerRuntime", () => {
    const dir = createTempDirSync("paseo-peer-runtime-", { cleanup: "manual" });
    tempDirs.push(dir);
    const file = path.join(dir, "peer-consent.json");
    const runtime = createPeerRuntime({ paseoHome: dir, now: () => 1_000 });

    runtime.connections.open({ peerServerId: "peer-1" });
    expect(loadPeerConnections(file, () => 1_000)).toEqual([
      expect.objectContaining({ peerServerId: "peer-1", state: "pending" }),
    ]);

    runtime.connections.accept("peer-1");
    expect(loadPeerConnections(file, () => 1_000)).toEqual([record]);

    runtime.connections.remove("peer-1");
    expect(loadPeerConnections(file, () => 1_000)).toEqual([]);
  });

  it("loads saved connections on runtime construction", () => {
    const dir = createTempDirSync("paseo-peer-runtime-load-", { cleanup: "manual" });
    tempDirs.push(dir);
    const file = path.join(dir, "peer-consent.json");
    savePeerConnections(file, [record]);

    const runtime = createPeerRuntime({ paseoHome: dir, now: () => 1_000 });
    expect(runtime.connections.get("peer-1")).toEqual(record);
    expect(JSON.parse(readFileSync(file, "utf8"))).toMatchObject({ version: 2 });
  });
});
