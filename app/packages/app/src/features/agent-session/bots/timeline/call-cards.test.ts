import { describe, expect, it } from "vitest";
import { botsHandoffCard } from "./handoff";
import { botsInstructionsSuggestion } from "./instructions";

const data = {
  dots: [{ id: "b", name: "Scout", instructions: "", spaceId: null }],
  chats: [
    {
      draftId: "d",
      dotId: "b",
      pageId: null,
      title: "",
      createdAt: 1,
      serverId: "h",
      workspaceId: "w",
      agentId: "target",
    },
  ],
};
const call = (output: unknown, status = "completed") => ({
  toolName: "mcp__amble__handoff_to_bot",
  status,
  detail: {
    type: "unknown" as const,
    input: { targetAgentId: "target", task: "Check the draft" },
    output,
  },
});

describe("hand-off card", () => {
  it("names the Bot that has the work and opens its chat", () => {
    expect(botsHandoffCard(call({ outcome: "handed_off" }), data, "h")).toEqual({
      state: "sent",
      name: "Scout",
      task: "Check the draft",
      route: "/dots?specialist=b&conversation=d",
    });
    expect(botsHandoffCard(call(null, "running"), data, "h")?.state).toBe("sending");
  });

  it("stays out of the way of a refused or failed hand-off", () => {
    expect(botsHandoffCard(call({ error: "BOT_HANDOFF_DENIED" }), data, "h")).toBeNull();
    expect(botsHandoffCard(call(null, "failed"), data, "h")).toBeNull();
    expect(botsHandoffCard(call({ outcome: "handed_off" }), data, "other")?.route).toBeNull();
  });
});

describe("suggested instructions", () => {
  const suggestion = { kind: "instructions_suggestion", instructions: "New", reason: "Asked." };

  it("reads only a completed suggestion", () => {
    const made = {
      toolName: "suggest_instructions",
      status: "completed",
      detail: { type: "unknown" as const, input: {}, output: { structuredContent: suggestion } },
    };
    expect(botsInstructionsSuggestion(made)).toEqual(suggestion);
    expect(botsInstructionsSuggestion({ ...made, status: "running" })).toBeNull();
    expect(botsInstructionsSuggestion({ ...made, toolName: "offer_check_in" })).toBeNull();
  });
});
