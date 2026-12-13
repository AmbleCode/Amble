// A Bot's or a service's chat is never shared, and a share ends when its chat becomes one. The real
// agent manager, storage, share service and host adapter; only the records Bots keep are stand-ins.
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseWorkspaceShareLink } from "@getpaseo/protocol/workspace-share";
import { BOT_AGENT_DESCRIPTOR_LABEL } from "@getpaseo/protocol/bot-creation";
import { describe, expect, it, onTestFinished } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { AgentManager } from "../../../server/agent/agent-manager.js";
import { AgentStorage } from "../../../server/agent/agent-storage.js";
import type { AgentClient, AgentSession } from "../../../server/agent/agent-sdk-types.js";
import { createBotChatCheck } from "../../agent-session/bots/chat-membership/index.js";
import { guestPort } from "./fixtures.js";
import { createWorkspaceShareHost, ownerPrincipals } from "./host-adapter.js";
import { createWorkspaceShareService } from "./service.js";
import { createShareStore } from "./store.js";

const MANAGED = "WORKSPACE_SHARE_AGENT_MANAGED";
const WORKSPACE = "workspace-shared";

const capabilities = {
  supportsStreaming: true,
  supportsSessionPersistence: true,
  supportsDynamicModes: false,
  supportsMcpServers: false,
  supportsReasoningStream: false,
  supportsToolInvocations: true,
};

function client(): AgentClient {
  const session: AgentSession = {
    id: "service-chat-session",
    provider: "codex",
    capabilities,
    run: async () => {
      throw new Error("Unexpected provider run");
    },
    startTurn: async () => ({ turnId: "turn" }),
    subscribe: () => () => {},
    async *streamHistory() {},
    getRuntimeInfo: async () => ({ provider: "codex", sessionId: "service-chat-session" }),
    getAvailableModes: async () => [],
    getCurrentMode: async () => null,
    setMode: async () => {},
    getPendingPermissions: () => [],
    respondToPermission: async () => {},
    describePersistence: () => ({ provider: "codex", sessionId: "service-chat-session" }),
    interrupt: async () => {},
    close: async () => {},
  };
  return {
    provider: "codex",
    capabilities,
    isAvailable: async () => true,
    fetchCatalog: async () => ({ models: [], modes: [] }),
    createSession: async () => session,
    resumeSession: async () => session,
  };
}

async function fixture(options: { owner?: { kind: "daemon" } } = {}) {
  const directory = await mkdtemp(join(tmpdir(), "amble-share-service-chat-"));
  const logger = createTestLogger();
  const storage = new AgentStorage(join(directory, "agents"), logger);
  const manager = new AgentManager({ clients: { codex: client() }, registry: storage, logger });
  const records = {
    enrolled: false,
    botAgent: false,
    assigned: false,
    managed: false,
    pages: false,
    coordinator: false,
    unreadable: false,
    principalsUnreadable: false,
  };
  const botChat = createBotChatCheck({
    enrolledDotId: async () => {
      if (records.unreadable) throw new Error("unreadable");
      return records.enrolled ? "dot" : null;
    },
    isBotAgent: async () => records.botAgent,
    assignedChats: async () => (records.assigned ? [{ agentId: agent.id }] : []),
    managedConnections: async () => records.managed,
    pageBound: async () => records.pages,
    coordinator: async () => (records.coordinator ? { dotId: "dot" } : null),
  });
  const workspace = {
    workspaceId: WORKSPACE,
    title: "My app",
    displayName: "My app",
    cwd: directory,
    archivedAt: null,
  };
  const service = createWorkspaceShareService({
    store: createShareStore(join(directory, "record")),
    host: createWorkspaceShareHost({
      paid: () => true,
      agentManager: manager,
      agentStorage: storage,
      workspaces: { get: async () => workspace as never },
      routes: () => ({
        relay: {
          serverId: "host-1",
          daemonPublicKeyB64: "a".repeat(43) + "=",
          relayEndpoint: "relay.example:443",
          relayUseTls: true,
        },
      }),
      botChat,
      isOwnerPrincipal: (principalId) => {
        if (records.principalsUnreadable) throw new Error("unreadable");
        return principalId === "owner" || principalId === "owner-phone";
      },
      logger,
    }),
    logger,
  });
  const agent = await manager.createAgent({ provider: "codex", cwd: directory }, undefined, {
    workspaceId: WORKSPACE,
    ...(options.owner
      ? { owner: { kind: "daemon", daemonId: "other", executionId: "execution" } }
      : {}),
  });
  await manager.flush();
  onTestFinished(async () => {
    service.close();
    await manager.closeAgent(agent.id).catch(() => undefined);
    await manager.flushForShutdown();
    await storage.flush();
    await rm(directory, { recursive: true, force: true });
  });
  const label = (key: string, value: string) =>
    manager.updateAgentMetadata(agent.id, { labels: { [key]: value } });
  return { manager, storage, service, agent, records, label };
}

type Fixture = Awaited<ReturnType<typeof fixture>>;
type Becomes = (f: Fixture) => unknown;

const record =
  (name: keyof Fixture["records"]): Becomes =>
  (f) => {
    f.records[name] = true;
  };

const kinds: Array<[string, Becomes]> = [
  [
    "carries a Bot descriptor",
    (f) =>
      f.label(
        BOT_AGENT_DESCRIPTOR_LABEL,
        JSON.stringify({
          version: 1,
          dotId: "dot",
          name: "Helper",
          instructions: "Help.",
          createdAt: 1,
        }),
      ),
  ],
  ["is enrolled as a Bot", record("enrolled")],
  ["is one of the runtime's Bot conversations", record("botAgent")],
  ["is saved as a Bot's chat", record("assigned")],
  ["holds a Bot connections reservation", record("managed")],
  ["has a Spaces page binding", record("pages")],
  ["is a project room Coordinator", record("coordinator")],
  [
    "belongs to someone other than the Owner",
    (f) => f.manager.adoptAgentOwner(f.agent.id, "channel:someone"),
  ],
  ["was made for Slack", (f) => f.label("lyre.slack.connection", "slack-1")],
  ["was made for a chat channel", (f) => f.label("lyre.channel.connection", "channel-1")],
  ["is a Bot's call request", (f) => f.label("amble.botCall.request", "pending:1")],
  ["cannot be checked against the Bots records", record("unreadable")],
  [
    "has an owner that cannot be checked",
    async (f) => {
      f.records.principalsUnreadable = true;
      await f.manager.adoptAgentOwner(f.agent.id, "owner-phone");
    },
  ],
];

describe("the Owner's principals", () => {
  const access = {
    requirePrincipal: (id: string) => {
      if (id === "revoked") throw new Error("PRINCIPAL_UNAVAILABLE");
      return { permissions: id === "phone" ? ["daemon.manage"] : ["preview.view"] };
    },
  };
  const isOwner = ownerPrincipals(access);

  it.each(["owner", "local-owner", "phone"])("includes %s", (id) => {
    expect(isOwner(id)).toBe(true);
  });

  it("includes nobody else, and does not answer for one it cannot find", () => {
    expect(isOwner("viewer")).toBe(false);
    expect(() => isOwner("revoked")).toThrow();
  });
});

describe("chats that are never shared", () => {
  it("shares an ordinary chat", async () => {
    const f = await fixture();
    await expect(f.service.inspect(f.agent.id)).resolves.toMatchObject({
      eligible: true,
      code: null,
    });
  });

  it("shares a chat the Owner made from another of their devices", async () => {
    const f = await fixture();
    await f.manager.adoptAgentOwner(f.agent.id, "owner-phone");
    await expect(f.service.create(f.agent.id, true)).resolves.toBeDefined();
  });

  it("refuses a chat run for another computer", async () => {
    const f = await fixture({ owner: { kind: "daemon" } });
    await expect(f.service.create(f.agent.id, true)).rejects.toThrow(MANAGED);
  });

  /** Releases the chat from memory, leaving only its saved record. */
  async function release(f: Fixture, saved: { remoteInference?: boolean } = {}) {
    await f.manager.closeAgent(f.agent.id);
    await f.manager.flush();
    const stored = (await f.storage.get(f.agent.id))!;
    await f.storage.upsert({ ...stored, config: { ...stored.config, ...saved } });
    expect(f.manager.getAgent(f.agent.id)).toBeNull();
  }

  it("keeps sharing an ordinary chat released from memory", async () => {
    const f = await fixture();
    await f.service.create(f.agent.id, true);
    await release(f);
    await f.service.sweep();
    expect((await f.service.list())[0]).toMatchObject({ state: "live" });
  });

  it("refuses a released chat saved as running on another computer's model", async () => {
    const f = await fixture();
    await release(f, { remoteInference: true });
    await expect(f.service.inspect(f.agent.id)).resolves.toMatchObject({
      eligible: false,
      code: MANAGED,
    });
    await expect(f.service.create(f.agent.id, true)).rejects.toThrow(MANAGED);
  });

  it("ends an open share of a released chat saved as running on another computer's model", async () => {
    const f = await fixture();
    await f.service.create(f.agent.id, true);
    await release(f, { remoteInference: true });
    await f.service.sweep();
    expect((await f.service.list())[0]).toMatchObject({ state: "ended", endedReason: "changed" });
  });

  it.each(kinds)("refuses a chat that %s", async (_name, becomes) => {
    const f = await fixture();
    await becomes(f);
    await expect(f.service.inspect(f.agent.id)).resolves.toMatchObject({
      eligible: false,
      code: MANAGED,
    });
    await expect(f.service.create(f.agent.id, true)).rejects.toThrow(MANAGED);
    expect(f.service.isShared(f.agent.id)).toBe(false);
  });

  it.each(kinds)("ends an open share when the chat %s", async (_name, becomes) => {
    const f = await fixture();
    const created = await f.service.create(f.agent.id, true);
    await becomes(f);
    await f.service.sweep();
    expect((await f.service.list())[0]).toMatchObject({ state: "ended", endedReason: "changed" });
    await expect(
      f.service.join(parseWorkspaceShareLink(created.invitation), guestPort()),
    ).rejects.toThrow("WORKSPACE_SHARE_ENDED");
  });
});
