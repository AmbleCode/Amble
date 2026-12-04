/**
 * A Bot chat's first connection reads where its history stands. Hosts that do not save timelines
 * (the daemon as it starts today) still answer for a loaded agent, so a Bot's first chat can start.
 */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished, test } from "vitest";
import type { SongCreationIntent } from "@getpaseo/protocol/song-creation";
import { AgentManager } from "../../../../server/agent/agent-manager.js";
import { AgentStorage } from "../../../../server/agent/agent-storage.js";
import { createTestAgentClients } from "../../../../server/test-utils/fake-agent-client.js";
import { createTestLogger } from "../../../../test-utils/test-logger.js";
import { createBotsInitialAdmission } from "../creation/index.js";
import {
  BotsPagesService,
  type BotsPagesAccess,
  type BotsPagesPersistence,
} from "../pages/index.js";
import { createBotsKnowledgeHost, createBotsThreadStampReader } from "./index.js";

const intent: SongCreationIntent = {
  draftId: "draft-one",
  dotId: "dot-one",
  spaceIds: ["space-one"],
  defaultSpaceId: "space-one",
  pageMode: "read",
  policy: { research: true, memory: false, learning: true, skillDelivery: false },
};

const unsaved = {
  getCommittedSnapshot: async (): Promise<never> => {
    throw new Error("no saved history in this test");
  },
};

async function fixture() {
  const home = await mkdtemp(join(tmpdir(), "amble-bot-thread-stamp-"));
  const logger = createTestLogger();
  const agentStorage = new AgentStorage(join(home, "agents"), logger);
  // As the daemon builds it: no durable timeline store.
  const manager = new AgentManager({
    logger,
    clients: createTestAgentClients(),
    registry: agentStorage,
  });
  onTestFinished(async () => {
    await agentStorage.flush();
    await rm(home, { recursive: true, force: true });
  });
  const agent = await manager.createAgent({ provider: "codex", cwd: home }, undefined, {
    workspaceId: undefined,
  });
  const readThreadStamp = createBotsThreadStampReader({ agents: manager, saved: unsaved });
  const access: BotsPagesAccess = {
    ownerId: "owner",
    actor: "owner",
    authorize: async () => true,
    authorizeAgent: async (id) => id === agent.id,
  };
  let pagesState: Parameters<BotsPagesPersistence["save"]>[1] | null = null;
  const pages = new BotsPagesService({
    persistence: {
      load: async () => structuredClone(pagesState),
      save: async (_owner, value) => {
        pagesState = structuredClone(value);
      },
    },
  });
  await pages.execute(access, {
    action: "link_space",
    spaceId: "space-one",
    name: "Notes",
    description: "",
  });
  const knowledge = createBotsKnowledgeHost({
    directory: join(home, "song", "knowledge"),
    pages,
    authorizeAgent: async (id) => id === agent.id,
    readThreadStamp,
    resolveAgentProject: async () => undefined,
  });
  const admit = createBotsInitialAdmission({ pages, knowledge: knowledge.service });
  return { manager, agent, readThreadStamp, access, admit };
}

test("a loaded agent's history is read on a host that does not save timelines", async () => {
  const f = await fixture();
  await expect(f.manager.readCommittedTimeline(f.agent.id)).rejects.toThrow(
    "MANAGER_EXECUTION_UNCERTAIN",
  );
  const head = f.manager.getLoadedTimelineHead(f.agent.id)!;
  await expect(f.readThreadStamp(f.agent.id)).resolves.toEqual({
    epoch: head.epoch,
    sequence: 0,
  });
});

test("a Bot's first chat is connected and enrolled before its first prompt", async () => {
  const f = await fixture();
  const result = await f.admit(f.access, f.agent.id, intent);
  expect(result.binding.mode).toBe("read");
  expect(result.policy.policy).toEqual(intent.policy);
  expect(result.policy.enrollment).toMatchObject({
    enabled: true,
    epoch: f.manager.getLoadedTimelineHead(f.agent.id)!.epoch,
    sequence: 0,
  });
});

test("a chat that already has history is not enrolled for learning", async () => {
  const f = await fixture();
  await f.manager.runAgent(f.agent.id, "Hello");
  const stamp = await f.readThreadStamp(f.agent.id);
  expect(stamp.sequence).toBeGreaterThan(0);
  await expect(f.admit(f.access, f.agent.id, intent)).rejects.toThrow("SONG_CREATION_NOT_ENROLLED");
});

test("a host that saves timelines still reads the committed timeline", async () => {
  const committed = { epoch: "saved-epoch", sequence: 4, rows: [] };
  const read = createBotsThreadStampReader({
    agents: {
      getAgent: () => ({}),
      hasDurableTimeline: () => true,
      readCommittedTimeline: async () => committed,
      getLoadedTimelineHead: () => ({ epoch: "loaded-epoch", seq: 9 }),
    },
    saved: unsaved,
  });
  await expect(read("agent-one")).resolves.toEqual({ epoch: "saved-epoch", sequence: 4 });
});

test("an agent that is not loaded is read from saved history", async () => {
  const read = createBotsThreadStampReader({
    agents: {
      getAgent: () => null,
      hasDurableTimeline: () => false,
      readCommittedTimeline: async () => {
        throw new Error("unused");
      },
      getLoadedTimelineHead: () => null,
    },
    saved: { getCommittedSnapshot: async () => ({ epoch: "saved-epoch", nextSeq: 3 }) },
  });
  await expect(read("agent-one")).resolves.toEqual({ epoch: "saved-epoch", sequence: 2 });
});
