import { expect, test } from "vitest";
import type { BotDocument } from "@getpaseo/protocol/bots";
import type { PaseoToolDefinition } from "../../../../server/agent/tools/types.js";
import { BotsAgentSetupService } from "./setup.js";
import { registerBotsAgentToolsInScope, type BotsAgentToolsPort } from "./tools.js";

const projectId = "project-marketing";

/** A project Coordinator: an ordinary agent with no Bots label, listed in no project's dotIds. */
function tools() {
  const document: BotDocument = {
    version: 1,
    bots: [{ id: `coordinator-${projectId}`, name: "Rimuru", instructions: "Coordinate" }],
    spaces: [],
    projects: [
      { id: projectId, name: "Marketing", spaceId: null, dotIds: [] },
      { id: "project-other", name: "Other", spaceId: null, dotIds: [] },
    ],
    chats: [],
  };
  const port = {
    service: new BotsAgentSetupService({ load: async () => null, save: async () => {} }),
    authorize: async () => true,
    candidates: async () => ({
      agents: [{ agentId: "chat", labels: {}, status: "idle", provider: "claude" }],
    }),
    assignments: {
      read: async () => ({ generation: 0, document: structuredClone(document) }),
      write: async () => ({ type: "saved" as const, generation: 1, document }),
    },
    coordinator: {
      identify: async () => ({ dotId: `coordinator-${projectId}`, projectId }),
      tools: {},
    },
  } as unknown as BotsAgentToolsPort;
  const registered = new Map<string, PaseoToolDefinition["handler"]>();
  registerBotsAgentToolsInScope(
    { callerAgentId: "chat", agentSchemas: true },
    port,
    (name, _config, handler) => registered.set(name, handler),
  );
  return (name: string, input: unknown = {}) => registered.get(name)!(input, {});
}

test("a Coordinator reads the project it coordinates, and no other", async () => {
  const run = tools();
  expect((await run("get_bots_project")).structuredContent).toMatchObject({
    projects: [{ id: projectId, mine: false, coordinates: true }],
  });
  expect((await run("get_bots_project", { projectId })).structuredContent).toMatchObject({
    projects: [{ id: projectId }],
  });
  await expect(run("get_bots_project", { projectId: "project-other" })).rejects.toThrow(
    "CHORDS_BOT_PROJECT_NOT_FOUND",
  );
});

test("reading its project does not let a Coordinator change it, and refusals say why", async () => {
  const run = tools();
  await expect(
    run("manage_bots_project_members", { projectId, action: "add", agentIds: ["chat"] }),
  ).rejects.toThrow("may change only a project it belongs to");
  await expect(
    run("manage_bots_project", { action: "rename", projectId, name: "Mine" }),
  ).rejects.toThrow("may change only a project it belongs to");
  await expect(run("remove_bot", { agentId: "chat" })).rejects.toThrow(
    "BOT_AGENT_SETUP_DENIED: this is for an ordinary chat only, and this conversation is a project Coordinator",
  );
});
