import { expect, test } from "vitest";
import { SONG_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/song-creation";
import { emptyDotsData } from "../model";
import { reconcileHostBotsAgents, type DiscoveredBotsAgent } from "./reconcile";

const agent: DiscoveredBotsAgent = {
  serverId: "computer",
  agentId: "agent-one",
  workspaceId: "workspace",
  provider: "codex",
  model: "custom-model",
  labels: {
    [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
      version: 1,
      dotId: "song-one",
      name: "Community researcher",
      instructions: "Research discussions and draft replies; do not post.",
      createdAt: 123,
    }),
  },
};

test("an agent-created Bots appears with its exact canonical conversation and model without granting access", () => {
  const data = reconcileHostBotsAgents(emptyDotsData(), [agent]);
  expect(data.dots).toEqual([
    {
      id: "song-one",
      name: "Community researcher",
      instructions: "Research discussions and draft replies; do not post.",
      spaceId: null,
      authorizedSpaceIds: [],
      modelBinding: { serverId: "computer", provider: "codex", model: "custom-model" },
    },
  ]);
  expect(data.chats).toEqual([
    {
      draftId: "host-song-agent-one",
      dotId: "song-one",
      pageId: null,
      title: "Community researcher",
      createdAt: 123,
      serverId: "computer",
      workspaceId: "workspace",
      agentId: "agent-one",
    },
  ]);
  expect(data.policy).toBeUndefined();
  expect(data.selectedDotId).toBeNull();
  expect(reconcileHostBotsAgents(data, [agent])).toBe(data);
});

test("discovery preserves drafts, selections, existing instructions and removed device copies", () => {
  const original = {
    ...emptyDotsData(),
    selectedDotId: "song-one",
    tasks: { "song-one": "Unsent draft" },
    dots: [{ id: "song-one", name: "My name", instructions: "My instructions", spaceId: null }],
  };
  const data = reconcileHostBotsAgents(original, [agent]);
  expect(data.dots).toBe(original.dots);
  expect(data.tasks).toBe(original.tasks);
  expect(data.selectedDotId).toBe("song-one");
  const removed = { ...data, dots: [], chats: [] };
  expect(reconcileHostBotsAgents(removed, [agent])).toBe(removed);
});

test("same-title agents stay distinct and a host change never rebinds a saved conversation", () => {
  const second = {
    ...agent,
    serverId: "second-computer",
    agentId: "agent-two",
    labels: {
      [SONG_AGENT_DESCRIPTOR_LABEL]: JSON.stringify({
        version: 1,
        dotId: "song-two",
        name: "Community researcher",
        instructions: "Other task",
        createdAt: 124,
      }),
    },
  };
  const data = reconcileHostBotsAgents(emptyDotsData(), [agent, second]);
  expect(data.dots.map((row) => row.id)).toEqual(["song-one", "song-two"]);
  expect(data.chats.map((row) => [row.serverId, row.agentId])).toEqual([
    ["computer", "agent-one"],
    ["second-computer", "agent-two"],
  ]);
});

test("invalid or missing labels do not create a specialist and capacity does not evict saved work", () => {
  const empty = emptyDotsData();
  expect(
    reconcileHostBotsAgents(empty, [
      { ...agent, labels: {} },
      { ...agent, labels: { [SONG_AGENT_DESCRIPTOR_LABEL]: "{invalid" } },
    ]),
  ).toBe(empty);
  const full = {
    ...empty,
    dots: Array.from({ length: 64 }, (_, i) => ({
      id: `saved-${i}`,
      name: "Saved",
      instructions: "Keep",
      spaceId: null,
    })),
  };
  expect(reconcileHostBotsAgents(full, [agent])).toBe(full);
});

const importedChat = (draftId: string, overrides: Record<string, unknown> = {}) => ({
  draftId,
  dotId: "song-one",
  pageId: null,
  title: "Community researcher",
  createdAt: 123,
  serverId: "computer",
  workspaceId: "workspace",
  agentId: "agent-one",
  ...overrides,
});

test("two devices that import the same agent name its chat the same way, so a sync sees one row", () => {
  const first = reconcileHostBotsAgents(emptyDotsData(), [agent]);
  // The second device already has an unrelated chat, which used to change the generated name.
  const busy = {
    ...emptyDotsData(),
    chats: [importedChat("chat-made-here", { agentId: "other-agent", serverId: "elsewhere" })],
  };
  const second = reconcileHostBotsAgents(busy, [agent]);
  expect(second.chats.at(-1)?.draftId).toBe(first.chats[0].draftId);
});

test("repeated imports of one agent from older builds collapse to a single chat", () => {
  const data = {
    ...emptyDotsData(),
    dots: [{ id: "song-one", name: "Community researcher", instructions: "x", spaceId: null }],
    chats: [
      importedChat("host-song-43-agent-one"),
      importedChat("host-song-9-agent-one"),
      importedChat("host-song-19-agent-one"),
    ],
  };
  const cleaned = reconcileHostBotsAgents(data, []);
  expect(cleaned.chats.map((row) => row.draftId)).toEqual(["host-song-43-agent-one"]);
  expect(cleaned.dots).toBe(data.dots);
  // Already one row: nothing changes.
  expect(reconcileHostBotsAgents(cleaned, [])).toBe(cleaned);
});

test("a chat the person made for the same agent is never treated as a repeated import", () => {
  const data = {
    ...emptyDotsData(),
    chats: [importedChat("host-song-1-agent-one"), importedChat("my-own-chat")],
  };
  expect(reconcileHostBotsAgents(data, [])).toBe(data);
});
