import { describe, expect, it, vi } from "vitest";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import { createBotsScheduleRemoval } from "./index.js";

function botLabels(dotId: string): Record<string, string> {
  return {
    [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
      version: 1,
      dotId,
      name: dotId,
      instructions: "Work.",
      createdAt: 1,
    }),
  };
}

function schedule(id: string, agentId: string, status: StoredSchedule["status"] = "active") {
  return {
    id,
    name: id,
    status,
    target: { type: "agent", agentId },
  } as StoredSchedule;
}

function fixture() {
  let schedules: StoredSchedule[] = [
    schedule("s-bot", "agent-bot"),
    schedule("s-other", "agent-other"),
    schedule("s-old", "agent-old"),
  ];
  const agents = [
    { id: "agent-bot", labels: botLabels("bot") },
    { id: "agent-old", labels: botLabels("removed-earlier"), archivedAt: "2026-01-01" },
    { id: "agent-other", labels: { plain: "agent" } },
  ];
  const deleted: string[] = [];
  const removal = createBotsScheduleRemoval({
    listSchedules: async () => schedules,
    deleteForAgent: async (agentId) => {
      const before = schedules.length;
      schedules = schedules.filter(
        (entry) => entry.target.type !== "agent" || entry.target.agentId !== agentId,
      );
      deleted.push(agentId);
      return before - schedules.length;
    },
    listAgents: async () => agents,
  });
  return { removal, deleted, schedules: () => schedules, agents };
}

describe("Bot schedule removal", () => {
  it("deletes only the removed Bot's schedules, including archived agents", async () => {
    const f = fixture();
    await expect(f.removal.deleteForDot("bot")).resolves.toEqual({ deleted: 1 });
    expect(f.deleted).toEqual(["agent-bot"]);
    expect(f.schedules().map((entry) => entry.id)).toEqual(["s-other", "s-old"]);
  });

  it("reports failure instead of success when a schedule remains", async () => {
    const removal = createBotsScheduleRemoval({
      listSchedules: async () => [schedule("stuck", "agent-bot")],
      deleteForAgent: async () => 0,
      listAgents: async () => [{ id: "agent-bot", labels: botLabels("bot") }],
    });
    await expect(removal.deleteForDot("bot")).rejects.toMatchObject({
      code: "CHORDS_BOT_SCHEDULE_REMOVAL_FAILED",
      remainingScheduleIds: ["stuck"],
    });
  });

  it("lists schedules left by earlier removals and never deletes them", async () => {
    const f = fixture();
    const rows = await f.removal.listOrphaned(new Set(["bot"]));
    expect(rows).toEqual([
      expect.objectContaining({
        scheduleId: "s-old",
        dotId: "removed-earlier",
        reason: "removed_bot",
      }),
    ]);
    expect(f.deleted).toEqual([]);
    expect(f.schedules()).toHaveLength(3);
  });

  it("lists a schedule whose target agent no longer exists, without deleting it", async () => {
    const removal = createBotsScheduleRemoval({
      listSchedules: async () => [schedule("missing", "gone")],
      deleteForAgent: async () => {
        throw new Error("must not delete");
      },
      listAgents: async () => [],
    });
    expect(await removal.listOrphaned(new Set())).toEqual([
      expect.objectContaining({ scheduleId: "missing", agentId: "gone", reason: "missing_agent" }),
    ]);
  });

  it("does nothing for a Bot with no agents or schedules", async () => {
    const deleteForAgent = vi.fn(async () => 0);
    const removal = createBotsScheduleRemoval({
      listSchedules: async () => [],
      deleteForAgent,
      listAgents: async () => [],
    });
    await expect(removal.deleteForDot("absent")).resolves.toEqual({ deleted: 0 });
    expect(deleteForAgent).not.toHaveBeenCalled();
  });
});
