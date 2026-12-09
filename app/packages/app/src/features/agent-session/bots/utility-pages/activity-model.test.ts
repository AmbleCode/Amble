import { describe, expect, it } from "vitest";
import type { ScheduleSummary } from "@getpaseo/protocol/schedule/types";
import type { DotChat, DotsData } from "../model";
import { botAgentLinks, cadenceLabel, schedulesByBot, timeLabel } from "./activity-model";

const chat = (
  dotId: string,
  createdAt: number,
  link: { serverId: string | null; agentId: string | null },
): DotChat => ({
  draftId: `${dotId}-${createdAt}`,
  dotId,
  pageId: null,
  title: dotId,
  createdAt,
  workspaceId: link.serverId ? "workspace" : null,
  ...link,
});

const data: Pick<DotsData, "dots" | "chats"> = {
  dots: [
    { id: "writer", name: "Writer", instructions: "", spaceId: null },
    { id: "editor", name: "Editor", instructions: "", spaceId: null },
  ],
  chats: [
    chat("writer", 1, { serverId: "host", agentId: "old" }),
    chat("writer", 3, { serverId: "host", agentId: "new" }),
    // A newer unsent chat has no agent yet and proves nothing.
    chat("writer", 9, { serverId: null, agentId: null }),
    chat("editor", 2, { serverId: "laptop", agentId: "ed" }),
    chat("gone", 4, { serverId: "host", agentId: "removed-bot" }),
  ],
};

type Row = ScheduleSummary & { serverId: string };
const schedule = (id: string, serverId: string, target: ScheduleSummary["target"]) =>
  ({ id, serverId, target }) as Row;

describe("Scheduled & activity", () => {
  it("links each saved Bot to its newest chat that already has an agent", () => {
    expect(botAgentLinks(data)).toEqual([
      { dotId: "writer", serverId: "host", agentId: "new" },
      { dotId: "editor", serverId: "laptop", agentId: "ed" },
    ]);
  });

  it("groups schedules by the Bot whose chat the scheduled agent is, on the same computer", () => {
    const grouped = schedulesByBot(data, [
      schedule("s1", "host", { type: "agent", agentId: "old" }),
      schedule("s2", "host", { type: "agent", agentId: "new" }),
      schedule("s3", "laptop", { type: "agent", agentId: "ed" }),
      // Same agent id on another computer is a different agent.
      schedule("s4", "laptop", { type: "agent", agentId: "new" }),
      schedule("s5", "host", { type: "new-agent" } as unknown as ScheduleSummary["target"]),
    ]);
    expect([...grouped.keys()]).toEqual(["writer", "editor"]);
    expect(grouped.get("writer")!.map((row) => row.id)).toEqual(["s1", "s2"]);
    expect(grouped.get("editor")!.map((row) => row.id)).toEqual(["s3"]);
  });

  it("scopes to one Bot by reading only that Bot's group", () => {
    const grouped = schedulesByBot(data, [
      schedule("s1", "host", { type: "agent", agentId: "new" }),
      schedule("s3", "laptop", { type: "agent", agentId: "ed" }),
    ]);
    expect(grouped.get("editor")!.map((row) => row.id)).toEqual(["s3"]);
    expect(grouped.get("nobody")).toBeUndefined();
  });

  it("describes a cadence in words", () => {
    expect(cadenceLabel({ type: "every", everyMs: 15 * 60_000 })).toBe("Every 15 min");
    expect(cadenceLabel({ type: "every", everyMs: 2 * 3_600_000 })).toBe("Every 2 h");
    expect(cadenceLabel({ type: "every", everyMs: 90 * 60_000 })).toBe("Every 90 min");
    expect(cadenceLabel({ type: "cron", expression: "0 9 * * 1" })).toBe("Cron 0 9 * * 1");
    expect(cadenceLabel({ type: "at", at: "2030-01-02T15:00:00.000Z" })).toMatch(/^Once at /);
  });

  it("shows a time only when one is known", () => {
    expect(timeLabel(null)).toBeNull();
    expect(timeLabel(undefined)).toBeNull();
    expect(timeLabel("not a date")).toBeNull();
    expect(timeLabel(0)).toBe(new Date(0).toLocaleString());
  });
});
