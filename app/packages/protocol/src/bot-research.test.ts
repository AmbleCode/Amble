import { expect, it } from "vitest";
import { BotResearchRequestSchema } from "./bot-research.js";
const request = {
  action: "run",
  serverId: "host",
  agentId: "agent",
  dotId: "dot",
  workspaceId: "workspace",
  runId: "11111111-1111-4111-8111-111111111111",
  stamp: {
    bindingRevision: 1,
    pageBindingRevision: 2,
    knowledgeGeneration: 0,
    configurationRevision: "config",
  },
  provider: "claude",
  model: "selected",
  searchServer: "Parallel",
  input: { topic: "Question", queries: ["topic facts"], urls: [], includeMemories: false },
};
it("requires exact stamped target and independent provider/model for explicit research", () => {
  expect(BotResearchRequestSchema.safeParse(request).success).toBe(true);
  expect(BotResearchRequestSchema.safeParse({ ...request, stamp: undefined }).success).toBe(false);
});
it.each([
  { input: { ...request.input, queries: ["a", "b", "c", "d"] } },
  { input: { ...request.input, urls: ["file:///private"] } },
  { input: { ...request.input, urls: ["https://name:secret@example.org/"] } },
  { headers: { Authorization: "caller-secret" } },
  { runId: "not-an-idempotency-key" },
])("refuses unbounded/credentialed/replayed authority in wire input %j", (change) => {
  expect(BotResearchRequestSchema.safeParse({ ...request, ...change }).success).toBe(false);
});
