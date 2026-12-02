import { describe, expect, it } from "vitest";
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import type { DotChat, BotsProject } from "../model";
import {
  botCostFact,
  budgetStopFact,
  formatNextRun,
  newestAgentChatByDot,
  projectNameByDot,
  scheduleFactForAgent,
} from "./row-facts-model";

const schedule = (over: Partial<ScheduleSummary> & { agentId?: string }): ScheduleSummary =>
  ({
    id: over.id ?? "s1",
    status: over.status ?? "active",
    nextRunAt: over.nextRunAt === undefined ? "2026-11-20T15:00:00.000Z" : over.nextRunAt,
    target: { type: "agent", agentId: over.agentId ?? "agent-a" },
  }) as ScheduleSummary;

describe("scheduleFactForAgent", () => {
  it("reports none when no schedule targets the agent", () => {
    expect(scheduleFactForAgent([schedule({ agentId: "other" })], "agent-a")).toEqual({
      kind: "none",
    });
  });
  it("reports the host's next run for one active schedule", () => {
    expect(scheduleFactForAgent([schedule({})], "agent-a")).toEqual({
      kind: "active",
      scheduleId: "s1",
      nextRunAt: "2026-11-20T15:00:00.000Z",
    });
  });
  it("reports paused without a next run", () => {
    expect(scheduleFactForAgent([schedule({ status: "paused" })], "agent-a")).toEqual({
      kind: "paused",
      scheduleId: "s1",
    });
  });
  it("defers when there are several, and ignores completed ones", () => {
    expect(scheduleFactForAgent([schedule({ id: "a" }), schedule({ id: "b" })], "agent-a")).toEqual(
      { kind: "multiple" },
    );
    expect(scheduleFactForAgent([schedule({ status: "completed" })], "agent-a")).toEqual({
      kind: "none",
    });
  });
});

describe("formatNextRun", () => {
  it("returns null for a missing or invalid timestamp", () => {
    expect(formatNextRun(null, 0)).toBeNull();
    expect(formatNextRun("not a date", 0)).toBeNull();
  });
  it("omits the date for today and includes it otherwise", () => {
    const now = new Date(2026, 10, 20, 9, 0).getTime();
    const today = new Date(2026, 10, 20, 15, 0).toISOString();
    const later = new Date(2026, 10, 22, 15, 0).toISOString();
    expect(formatNextRun(today, now, "en-US")).not.toMatch(/Nov/);
    expect(formatNextRun(later, now, "en-US")).toMatch(/Nov 22/);
  });
});

describe("botCostFact", () => {
  it("shows nothing when the provider reported no cost", () => {
    expect(botCostFact(undefined, 5)).toEqual({ amount: null, overWarning: false });
  });
  it("flags only when the reported cost reaches the saved warning", () => {
    expect(botCostFact(4.9, 5).overWarning).toBe(false);
    expect(botCostFact(5, 5)).toEqual({ amount: "5", overWarning: true });
    expect(botCostFact(9, null).overWarning).toBe(false);
  });
});

describe("newestAgentChatByDot", () => {
  it("picks the newest unarchived chat attached to an agent", () => {
    const chat = (over: Partial<DotChat>) =>
      ({ dotId: "d", serverId: "h", agentId: "a", createdAt: 1, ...over }) as DotChat;
    const map = newestAgentChatByDot([
      chat({ createdAt: 1, agentId: "old" }),
      chat({ createdAt: 3, agentId: "archived", archivedAt: 9 }),
      chat({ createdAt: 2, agentId: "new" }),
      chat({ createdAt: 5, agentId: null }),
    ]);
    expect(map.get("d")?.agentId).toBe("new");
  });
});

describe("projectNameByDot", () => {
  it("maps each bot to its first project", () => {
    const projects = [
      { id: "p1", name: " Launch ", spaceId: null, dotIds: ["a", "b"] },
      { id: "p2", name: "Other", spaceId: null, dotIds: ["b"] },
    ] as BotsProject[];
    const names = projectNameByDot(projects);
    expect(names.get("a")).toBe("Launch");
    expect(names.get("b")).toBe("Launch");
    expect(projectNameByDot(undefined).size).toBe(0);
  });
});

describe("budgetStopFact", () => {
  it("says nothing for off, armed or no report", () => {
    expect(budgetStopFact(null)).toBeNull();
    expect(budgetStopFact({ stop: "off", reason: null })).toBeNull();
    expect(budgetStopFact({ stop: "armed", reason: null })).toBeNull();
  });
  it("maps the host's stop states without upgrading them", () => {
    expect(budgetStopFact({ stop: "requested", reason: "running_time" })).toEqual({
      state: "requested",
      reason: "running_time",
    });
    expect(budgetStopFact({ stop: "execution_stopped", reason: "reported_cost" })).toEqual({
      state: "stopped",
      reason: "reported_cost",
    });
    expect(budgetStopFact({ stop: "refused", reason: null })?.state).toBe("refused");
  });
});
