import { describe, expect, it } from "vitest";
import { createPeerAuditLog, formatPeerAuditLine } from "./audit.js";

const repoKey = { host: "github.com", owner: "o", name: "r" };

describe("createPeerAuditLog", () => {
  it("appends JSONL and lists events with a timestamp", () => {
    const lines: string[] = [];
    const log = createPeerAuditLog({ now: () => 42, append: (line) => lines.push(line) });
    const event = log.record({ event: "lookup.received", peerServerId: "peer-1", repoKey });
    expect(event.ts).toBe(42);
    expect(log.list()).toEqual([event]);
    expect(lines).toEqual([formatPeerAuditLine(event)]);
    expect(lines[0]?.endsWith("\n")).toBe(true);
  });

  it("records connection events and denials with reasons", () => {
    const log = createPeerAuditLog({ now: () => 7 });
    log.record({ event: "connection.requested", peerServerId: "peer-1" });
    log.record({
      event: "connection.declined",
      peerServerId: "peer-1",
      reason: "unknown-request",
    });
    expect(log.list().map((event) => event.event)).toEqual([
      "connection.requested",
      "connection.declined",
    ]);
  });
});
