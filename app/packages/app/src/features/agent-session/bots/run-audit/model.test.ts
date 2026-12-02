import { describe, expect, it } from "vitest";
import type { SongRunAuditEntry as BotsRunAuditEntry } from "@getpaseo/protocol/song-run-audit";
import {
  appendEntries,
  classifyAuditError,
  emptyStateKey,
  initiatorLabel,
  runAuditReference,
} from "./model";

const entry = (seq: number): BotsRunAuditEntry => ({
  seq,
  runId: `r${seq}`,
  phase: "started",
  at: 0,
  botId: "bot",
  initiator: { kind: "schedule", sourceId: null },
  action: "run",
  secretRequested: false,
  detail: null,
});

describe("run audit model", () => {
  it("names initiators in plain language and keeps unknown kinds visible", () => {
    expect(initiatorLabel("handoff")).toBe("Another bot (handoff)");
    expect(initiatorLabel("person")).toBe("You");
    expect(initiatorLabel("robot")).toBe("robot");
  });
  it("separates denied from unavailable", () => {
    expect(classifyAuditError(new Error("SONG_RUN_AUDIT_DENIED"))).toBe("denied");
    expect(classifyAuditError(new Error("timeout"))).toBe("unavailable");
  });
  it("picks the empty state by filter", () => {
    expect(emptyStateKey(false)).toBe("none");
    expect(emptyStateKey(true)).toBe("filtered");
  });
  it("appends without duplicating seq", () => {
    expect(appendEntries([entry(3), entry(2)], [entry(2), entry(1)]).map((e) => e.seq)).toEqual([
      3, 2, 1,
    ]);
  });
});

describe("runAuditReference", () => {
  it("is the first eight letters and digits of the run id", () => {
    expect(runAuditReference("a1b2c3d4-0000-4000-8000-000000000000")).toBe("a1b2c3d4");
    expect(runAuditReference("r7")).toBe("r7");
    expect(runAuditReference("")).toBe("");
  });
});
