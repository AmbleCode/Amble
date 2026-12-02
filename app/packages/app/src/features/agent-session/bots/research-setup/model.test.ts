import { expect, it } from "vitest";
import type { SongResearchStatus } from "@getpaseo/protocol/song-research";
import { prepareBotsResearchRun } from "./model";
const status: SongResearchStatus = {
  type: "status",
  target: { serverId: "host", agentId: "agent", dotId: "dot", workspaceId: "workspace" },
  stamp: {
    bindingRevision: 1,
    pageBindingRevision: 2,
    knowledgeGeneration: 0,
    configurationRevision: "config",
  },
  researchAllowed: true,
  memoryAllowed: false,
  models: [{ provider: "claude", model: "independent", label: "Independent" }],
  searchServers: [{ name: "Parallel" }],
};
const input = {
  status,
  runId: "11111111-1111-4111-8111-111111111111",
  provider: "claude",
  model: "independent",
  searchServer: "Parallel",
  topic: "Question",
  queries: "first topic query\nsecond query",
  urls: "https://example.org/source",
  includeMemories: false,
};
it("freezes exact target, current authority stamp and independent model without altering source metadata", () => {
  const request = prepareBotsResearchRun(input);
  expect(request).toMatchObject({
    ...status.target,
    stamp: status.stamp,
    model: "independent",
    input: { queries: ["first topic query", "second query"] },
  });
  expect(status.models[0].model).toBe("independent");
});
it.each([
  { queries: "a\nb\nc\nd" },
  { urls: "https://name:secret@example.org/" },
  { includeMemories: true },
  { model: "not-current" },
  { searchServer: "unregistered" },
  { queries: "" },
])("rejects unsaved/invalid/unauthorized research edits: %j", (change) => {
  expect(() => prepareBotsResearchRun({ ...input, ...change })).toThrow("SONG_RESEARCH_INVALID");
});
