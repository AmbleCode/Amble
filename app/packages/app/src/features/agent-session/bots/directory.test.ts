// No Conduit code is used. Cases cover Amble's Bot directory model and the rule that
// only titles and counts leave the host, never memory text or secret values.
import { describe, expect, test } from "vitest";
import type { BotKnowledgeSnapshot } from "@getpaseo/protocol/bot-knowledge";
import { buildBotDirectory, directoryLines } from "./directory";
import { readDotsData } from "./model";

const data = readDotsData({
  version: 1,
  spaces: [{ id: "s1", name: "Research", description: "" }],
  dots: [
    {
      id: "a",
      name: "Researcher",
      instructions: "",
      spaceId: "s1",
      policy: { research: true, memory: true, connectedApps: true, learning: true },
    },
    { id: "b", name: "Writer", instructions: "", spaceId: null },
  ],
  projects: [],
  pages: [
    {
      id: "p1",
      spaceId: "s1",
      parentId: null,
      title: "Notes",
      content: "private",
      revision: 1,
      updatedAt: 1,
      provenance: null,
    },
  ],
  tab: "dots",
  selectedSpaceId: null,
  selectedDotId: null,
  selectedPageId: null,
  tasks: {},
  query: "",
  layout: "list",
  sort: "recent",
  chats: [
    {
      draftId: "c1",
      dotId: "a",
      pageId: null,
      title: "Work",
      createdAt: 10,
      serverId: "host-1",
      workspaceId: "w",
      agentId: "agent-a",
    },
  ],
});

const origin = (dotId: string) => ({
  agentId: `agent-${dotId}`,
  dotId,
  bindingRevision: 1,
  pageBindingRevision: 1,
  enrollmentId: "e1",
  createdAt: 1,
  method: "explicit-save" as const,
});

const snapshot: BotKnowledgeSnapshot = {
  generation: 1,
  binding: null,
  latestCapture: {
    id: "r1",
    requestId: "req",
    digest: "d",
    draft: {
      title: "Market scan",
      query: "q",
      brief: "secret brief text",
      sources: [],
      status: "partial",
      limitations: [],
      errorCode: null,
    },
    origin: origin("a"),
    archived: false,
    learningEligible: false,
  },
  archive: [],
  memories: [
    {
      id: "m1",
      title: "Client tone",
      text: "SECRET MEMORY TEXT",
      revision: 1,
      enabled: true,
      deleted: false,
      origin: origin("a"),
      updatedAt: 1,
    },
    {
      id: "m2",
      title: "Off",
      text: "hidden",
      revision: 1,
      enabled: false,
      deleted: false,
      origin: origin("a"),
      updatedAt: 1,
    },
  ],
  proposals: [
    {
      id: "pr1",
      requestId: "r",
      digest: "d",
      kind: "memory",
      title: "Tone guide",
      content: "SECRET DRAFT",
      captureIds: ["r1"],
      origin: origin("a"),
      decision: "pending",
      decidedAt: null,
      memoryId: null,
      appliedSkill: null,
    },
  ],
};

describe("Bot directory", () => {
  test("shows what each Bot keeps as titles and counts, without contents or secrets", () => {
    const entries = buildBotDirectory(data, new Map([["a", snapshot]]));
    expect(entries.map((entry) => entry.name)).toEqual(["Researcher", "Writer"]);
    expect(entries[0]!.keeps.memories).toEqual(["Client tone"]);
    expect(entries[0]!.keeps.research).toEqual(["Market scan"]);
    expect(entries[0]!.keeps.proposals).toEqual(["Tone guide"]);
    expect(entries[0]!.keeps.spaces).toEqual(["Research"]);
    expect(entries[0]!.keeps.pages).toBe(1);
    expect(entries[0]!.keeps.chats).toBe(1);
    expect(entries[0]!.keeps.connectedApps).toBe(true);
    const text = directoryLines(entries[0]!).join("\n");
    expect(text).toContain("Client tone");
    expect(text).not.toContain("SECRET");
    expect(text).not.toContain("private");
    expect(directoryLines(entries[1]!)).toEqual([]);
  });
});
