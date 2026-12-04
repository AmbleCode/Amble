import { describe, expect, it } from "vitest";
import type { AgentTimelineItem } from "../../../server/agent/agent-sdk-types.js";
import { TimelineGuarantees } from "./index.js";

function assistant(text: string): AgentTimelineItem {
  return {
    type: "assistant_message",
    messageId: `m-${text}`,
    text,
    status: "ready",
  } as AgentTimelineItem;
}

describe("completion cursor", () => {
  it("returns the turn's bounds while the history continues from where it started", () => {
    const guarantees = new TimelineGuarantees();
    guarantees.seed("agent-1", [assistant("one")], true, 3);
    guarantees.beginTurn("agent-1", "turn-1");

    expect(guarantees.captureCursor("agent-1", { epoch: "epoch-a", seq: 7 })).toEqual({
      epoch: "epoch-a",
      seq: 7,
      agentId: "agent-1",
      turnId: "turn-1",
      afterSeq: 3,
    });
  });

  it("returns null when no turn was opened", () => {
    const guarantees = new TimelineGuarantees();
    expect(guarantees.captureCursor("agent-1", { epoch: "epoch-a", seq: 1 })).toBeNull();
  });

  it("returns null after the history was replaced under the turn", () => {
    const guarantees = new TimelineGuarantees();
    guarantees.seed("agent-1", [assistant("one")], true, 9);
    guarantees.beginTurn("agent-1", "turn-1");

    expect(guarantees.captureCursor("agent-1", { epoch: "epoch-b", seq: 2 })).toBeNull();
  });

  it("returns null when the history is gone", () => {
    const guarantees = new TimelineGuarantees();
    guarantees.beginTurn("agent-1", "turn-1");

    expect(guarantees.captureCursor("agent-1", null)).toBeNull();
  });

  it("forgets the turn when it ends without a proof", () => {
    const guarantees = new TimelineGuarantees();
    guarantees.beginTurn("agent-1", "turn-1");
    guarantees.endTurn("agent-1");

    expect(guarantees.captureCursor("agent-1", { epoch: "epoch-a", seq: 3 })).toBeNull();
  });

  it("keeps one turn per agent", () => {
    const guarantees = new TimelineGuarantees();
    guarantees.seed("agent-1", [], true, 3);
    guarantees.seed("agent-2", [], true, 9);
    guarantees.beginTurn("agent-1", "turn-1");
    guarantees.beginTurn("agent-2", "turn-2");

    expect(guarantees.captureCursor("agent-1", { epoch: "epoch-a", seq: 4 })?.afterSeq).toBe(3);
    expect(guarantees.captureCursor("agent-2", { epoch: "epoch-b", seq: 10 })?.afterSeq).toBe(9);
  });
});

describe("payload accounting", () => {
  it("counts seeded rows and appends", () => {
    const guarantees = new TimelineGuarantees();
    guarantees.seed("agent-1", [assistant("one"), assistant("two")], true, 2);
    guarantees.noteAppend("agent-1", assistant("three"), 3);

    const metrics = guarantees.metrics(() => true);
    expect(metrics.totalItems).toBe(3);
    expect(metrics.maxItemsPerAgent).toBe(3);
    expect(metrics.retainedTimelines).toBe(1);
    expect(metrics.estimatedPayloadBytes).toBeGreaterThan(0);
  });

  it("subtracts retired rows and never goes below zero", () => {
    const guarantees = new TimelineGuarantees();
    guarantees.seed("agent-1", [assistant("one")], true);
    const before = guarantees.metrics(() => true).estimatedPayloadBytes;

    guarantees.noteRetired("agent-1", [assistant("one"), assistant("two")]);

    const after = guarantees.metrics(() => true);
    expect(after.totalItems).toBe(0);
    expect(after.estimatedPayloadBytes).toBe(0);
    expect(before).toBeGreaterThan(0);
  });

  it("reports closed agents' payload separately", () => {
    const guarantees = new TimelineGuarantees();
    guarantees.seed("open", [assistant("one")], true);
    guarantees.seed("closed", [assistant("two")], false);

    const metrics = guarantees.metrics((agentId) => agentId === "open");
    expect(metrics.retainedTimelines).toBe(2);
    expect(metrics.closedTimelines).toBe(1);
    expect(metrics.closedEstimatedPayloadBytes).toBeGreaterThan(0);
    expect(metrics.closedEstimatedPayloadBytes).toBeLessThan(metrics.estimatedPayloadBytes);
  });

  it("reports no evicted timelines because rows are not held in memory", () => {
    const guarantees = new TimelineGuarantees();
    guarantees.seed("agent-1", [assistant("one")], false);

    expect(guarantees.metrics(() => false).evictedTimelines).toBe(0);
  });

  it("replaces the accounting when a history is rewritten", () => {
    const guarantees = new TimelineGuarantees();
    guarantees.seed("agent-1", [assistant("one"), assistant("two")], true);
    guarantees.reset("agent-1", [assistant("one")]);

    const metrics = guarantees.metrics(() => true);
    expect(metrics.totalItems).toBe(1);
    expect(metrics.maxItemsPerAgent).toBe(1);
  });

  it("drops everything when an agent is forgotten", () => {
    const guarantees = new TimelineGuarantees();
    guarantees.seed("agent-1", [assistant("one")], true);
    guarantees.beginTurn("agent-1", "turn-1");
    guarantees.forget("agent-1");

    expect(guarantees.metrics(() => true).totalItems).toBe(0);
    expect(guarantees.captureCursor("agent-1", { epoch: "epoch-a", seq: 2 })).toBeNull();
  });
});
