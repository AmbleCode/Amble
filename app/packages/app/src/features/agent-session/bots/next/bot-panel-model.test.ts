import { describe, expect, it } from "vitest";
import type { Dot, DotChat } from "../model";
import { BOT_THINGS, botPanelRows } from "./bot-panel-model";

const dot: Dot = { id: "writer", name: "Writer", instructions: "", spaceId: null };

function chat(patch: Partial<DotChat>): DotChat {
  return {
    draftId: "chat",
    dotId: "writer",
    pageId: null,
    title: "Chat",
    createdAt: 1,
    serverId: "host",
    workspaceId: "workspace",
    agentId: "agent",
    ...patch,
  };
}

describe("the Bot panel's eight things", () => {
  it("keeps the design's fixed order", () => {
    expect(BOT_THINGS).toEqual([
      "conversations",
      "routines",
      "memory",
      "skills",
      "apps",
      "computer",
      "approvals",
      "activity",
    ]);
  });

  it("lists only what can be set for a Bot with no chat on a computer", () => {
    const rows = botPanelRows({ dot, chats: [chat({ serverId: null, agentId: null })] });
    expect(rows.map((row) => row.thing)).toEqual(["apps", "computer", "approvals"]);
    expect(rows.find((row) => row.thing === "apps")).toMatchObject({
      target: { kind: "group", group: "capabilities" },
      on: false,
    });
  });

  it("adds chats, routines and activity once a chat runs on a computer, and memory when it remembers", () => {
    const rows = botPanelRows({
      dot: {
        ...dot,
        policy: { research: false, memory: true, connectedApps: true, learning: false },
      },
      chats: [
        chat({ draftId: "a" }),
        chat({ draftId: "b", archivedAt: 5 }),
        chat({ draftId: "c", dotId: "scout" }),
      ],
    });
    expect(rows.map((row) => row.thing)).toEqual([
      "conversations",
      "routines",
      "memory",
      "apps",
      "computer",
      "approvals",
      "activity",
    ]);
    // Only this Bot's chats that are not archived are counted.
    expect(rows[0]).toEqual({
      thing: "conversations",
      target: { kind: "group", group: "conversations" },
      chats: 1,
    });
    // Routines are their own place: schedules, check-ins, responsibilities and tracked pages in
    // one list (they used to sit with the chats list in the form).
    expect(rows[1]!.target).toEqual({ kind: "routines" });
    // Memory is its own place; Activity is not in the new layout yet: it opens the current one.
    expect(rows[2]!.target).toEqual({ kind: "upkeep", place: "memory" });
    expect(rows[3]).toMatchObject({ thing: "apps", on: true });
    expect(rows[4]!.target).toEqual({ kind: "group", group: "computer" });
    // Approvals are the computer's rules and auto-review, in the Computer part.
    expect(rows[5]!.target).toEqual({ kind: "group", group: "computer" });
    expect(rows[6]!.target).toEqual({ kind: "current" });
  });

  it("counts learning as remembering", () => {
    const rows = botPanelRows({
      dot: {
        ...dot,
        policy: { research: false, memory: false, connectedApps: false, learning: true },
      },
      chats: [],
    });
    expect(rows.map((row) => row.thing)).toContain("memory");
  });

  it("lists Skills, as its own place, only for a Bot that learns", () => {
    const withPolicy = (learning: boolean) =>
      botPanelRows({
        dot: {
          ...dot,
          policy: { research: false, memory: true, connectedApps: false, learning },
        },
        chats: [],
      });
    expect(withPolicy(false).map((row) => row.thing)).not.toContain("skills");
    const learns = withPolicy(true);
    expect(learns.map((row) => row.thing)).toEqual([
      "memory",
      "skills",
      "apps",
      "computer",
      "approvals",
    ]);
    expect(learns.find((row) => row.thing === "skills")!.target).toEqual({
      kind: "upkeep",
      place: "skills",
    });
  });
});
