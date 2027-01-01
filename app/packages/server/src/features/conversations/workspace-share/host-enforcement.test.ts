// The real agent manager, Claude adapter, storage, share service and host adapter together. Only
// the Claude program itself is replaced.
import { mkdir, realpath } from "node:fs/promises";
import path from "node:path";
import type { CanUseTool, Options, Query } from "@anthropic-ai/claude-agent-sdk";
import { parseWorkspaceShareLink } from "@getpaseo/protocol/workspace-share";
import type { GuestItem } from "@getpaseo/protocol/workspace-share-guest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { OWNER_CONNECTION_ACTOR } from "../../agent-session/agent-mode-guard/index.js";
import { AgentManager } from "../../../server/agent/agent-manager.js";
import { AgentStorage } from "../../../server/agent/agent-storage.js";
import { respondToAgentPermission } from "../../../server/agent/permission-response.js";
import { ClaudeAgentClient } from "../../../server/agent/providers/claude/agent.js";
import type { ClaudeQueryInput } from "../../../server/agent/providers/claude/query.js";
import { guestPort, settled } from "./fixtures.js";
import { createWorkspaceShareHost } from "./host-adapter.js";
import { createWorkspaceShareService } from "./service.js";
import { createShareStore } from "./store.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const AGENT = "00000000-0000-4000-8000-000000000901";
const WORKSPACE = "workspace-shared";
const OWNER_ONLY = "WORKSPACE_SHARE_OWNER_APPROVAL_REQUIRED";

const init = {
  type: "system",
  subtype: "init",
  session_id: "shared-session",
  permissionMode: "default",
  model: "claude-sonnet-4-6",
  tools: ["Bash", "Read"],
  mcp_servers: [],
  plugins: [],
};
const reply = { type: "assistant", message: { content: [{ type: "text", text: "All done." }] } };
const result = {
  type: "result",
  subtype: "success",
  usage: { input_tokens: 1, cache_read_input_tokens: 0, output_tokens: 1 },
  total_cost_usd: 0,
};

function scriptedQuery(events: unknown[]): Query {
  let index = 0;
  let finish = () => {};
  const idle = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const done = { done: true as const, value: undefined };
  return {
    next: async () => {
      if (index < events.length) return { done: false, value: events[index++] };
      await idle;
      return done;
    },
    return: async () => {
      finish();
      return done;
    },
    interrupt: async () => finish(),
    close: () => finish(),
    setPermissionMode: async () => undefined,
    setModel: async () => undefined,
    applyFlagSettings: async () => undefined,
    supportedModels: async () => [],
    supportedCommands: async () => [],
    [Symbol.asyncIterator]() {
      return this;
    },
  } as unknown as Query;
}

let base: string;
let root: string;
let storage: AgentStorage;
let launched: Options[];
let script: unknown[];
const open: Array<() => Promise<void>> = [];

beforeEach(async () => {
  base = await realpath(await createTempDir("share-host-", { cleanup: "manual" }));
  root = path.join(base, "workspace");
  await mkdir(root);
  storage = new AgentStorage(path.join(base, "agents"), createTestLogger());
  launched = [];
  script = [init, reply, result];
});

afterEach(async () => {
  while (open.length > 0) await open.pop()!();
  await storage.flush().catch(() => undefined);
  await removeTempDir(base);
});

async function boot(modeId = "default") {
  const logger = createTestLogger();
  const queryFactory = vi.fn((input: ClaudeQueryInput) => {
    launched.push(input.options);
    return scriptedQuery([...script]);
  });
  const claude = new ClaudeAgentClient({
    logger,
    queryFactory,
    resolveBinary: async () => "/fixture/claude",
  });
  vi.spyOn(claude, "isAvailable").mockResolvedValue(true);
  const manager = new AgentManager({ clients: { claude }, registry: storage, logger });
  manager.setHostMcpServers({ hostTools: { type: "stdio", command: "host-tools" } } as never);
  const workspace = {
    workspaceId: WORKSPACE,
    title: "My app",
    displayName: "My app",
    cwd: root,
    archivedAt: null as string | null,
  };
  const service = createWorkspaceShareService({
    store: createShareStore(path.join(base, "record")),
    host: createWorkspaceShareHost({
      paid: () => true,
      agentManager: manager,
      agentStorage: storage,
      workspaces: { get: async () => workspace as never },
      botChat: async () => false,
      isOwnerPrincipal: () => true,
      routes: () => ({
        relay: {
          serverId: "host-1",
          daemonPublicKeyB64: "a".repeat(43) + "=",
          relayEndpoint: "relay.example:443",
          relayUseTls: true,
        },
      }),
      logger,
    }),
    logger,
  });
  manager.setWorkspaceShareAuthority(service);
  open.push(async () => {
    service.close();
    await manager.closeAgent(AGENT).catch(() => undefined);
    await manager.flush().catch(() => undefined);
  });
  await manager.createAgent(
    {
      provider: "claude",
      cwd: root,
      model: "claude-sonnet-4-6",
      modeId,
      mcpServers: { external: { type: "stdio", command: "owner-connector" } },
    },
    AGENT,
    { workspaceId: WORKSPACE },
  );
  await manager.flush();
  return { manager, service, queryFactory };
}

async function shared() {
  const host = await boot();
  const created = await host.service.create(AGENT, true);
  const link = parseWorkspaceShareLink(created.invitation);
  const port = guestPort();
  const guest = await host.service.join({ ...link, name: "Ada" }, port);
  guest.start();
  await settled(() => port.of("amble.workspace-share.snapshot").length > 0);
  return { ...host, guest, port, link, shareId: link.shareId };
}

interface Asking {
  handlePermissionRequest: CanUseTool;
}

/** The words in what a guest was sent. */
const words = (items: GuestItem[]) =>
  items.flatMap((item) =>
    item.type === "user_message" || item.type === "assistant_message"
      ? [[item.type, item.text]]
      : [],
  );

/** The Claude program asking to run a command, as it would during a turn. */
async function askToRun(manager: AgentManager) {
  const session = manager.getAgent(AGENT)!.session as unknown as Asking;
  const stop = new AbortController();
  const answer = session.handlePermissionRequest("Bash", { command: "npm test" }, {
    signal: stop.signal,
    toolUseID: "tool-1",
  } as never);
  answer.catch(() => undefined);
  open.push(async () => stop.abort());
  // Events reach the manager through the running turn or the session's own subscription.
  const request = await vi.waitFor(() => {
    const [pending] = [...manager.getAgent(AGENT)!.pendingPermissions.values()];
    if (!pending) throw new Error("no request");
    return pending;
  });
  return { request, answer };
}

const closeTab = (manager: AgentManager, changeId = "1") =>
  manager.updateAgentMetadata(AGENT, {
    labels: { "amble.chat.visibility": JSON.stringify({ visible: false, changeId }) },
  });

const joinedState = async (service: Awaited<ReturnType<typeof boot>>["service"]) =>
  (await service.list())[0];

describe("a shared chat on the host", () => {
  it("keeps the chat's normal tools, runs the guest's message and shows it the reply", async () => {
    const { manager, guest, port, queryFactory } = await shared();
    const session = manager.getAgent(AGENT)!.session;
    await guest.prompt("please finish");
    await vi.waitFor(() =>
      expect(words(port.items())).toEqual([
        ["user_message", "please finish"],
        ["assistant_message", "All done."],
      ]),
    );
    expect(port.items()[0]).toMatchObject({ sender: "Ada" });
    expect(manager.getAgent(AGENT)!.session).toBe(session);
    expect(queryFactory).toHaveBeenCalledTimes(1);
    const options = launched[0]!;
    expect(options.tools).not.toEqual([]);
    expect(Object.keys(options.mcpServers ?? {})).toEqual(
      expect.arrayContaining(["external", "hostTools"]),
    );
  });

  it("shows a command and scrubs a value its output marks as a secret", async () => {
    script = [
      init,
      {
        type: "assistant",
        message: {
          content: [
            { type: "tool_use", id: "tool-9", name: "Bash", input: { command: "cat notes.txt" } },
          ],
        },
      },
      {
        type: "user",
        message: {
          content: [{ type: "tool_result", tool_use_id: "tool-9", content: "TOKEN=visible" }],
        },
      },
      reply,
      result,
    ];
    const { guest, port } = await shared();
    await guest.prompt("show the notes");
    await vi.waitFor(() => {
      const shown = JSON.stringify(port.items());
      expect(shown).toContain("cat notes.txt");
      expect(shown).toContain("TOKEN=[redacted]");
      expect(shown).not.toContain("TOKEN=visible");
    });
  });

  it("lets only the Owner allow a command", async () => {
    const { manager } = await shared();
    const { request, answer } = await askToRun(manager);
    expect(request.metadata).toMatchObject({ workspaceShare: true });

    // Agents, channels and add-ons answer through these paths.
    await expect(
      manager.respondToPermission(AGENT, request.id, { behavior: "allow" }),
    ).rejects.toThrow(OWNER_ONLY);
    await expect(
      respondToAgentPermission({
        agentManager: manager,
        agentId: AGENT,
        requestId: request.id,
        response: { behavior: "allow" },
        logger: createTestLogger(),
      }),
    ).rejects.toThrow(OWNER_ONLY);
    expect(manager.getAgent(AGENT)!.pendingPermissions.size).toBe(1);

    await respondToAgentPermission({
      agentManager: manager,
      agentId: AGENT,
      requestId: request.id,
      response: { behavior: "allow" },
      logger: createTestLogger(),
      ownerDecision: true,
    });
    await expect(answer).resolves.toMatchObject({ behavior: "allow" });
  });

  it("lets anyone refuse a command", async () => {
    const { manager } = await shared();
    const { request, answer } = await askToRun(manager);
    await manager.respondToPermission(AGENT, request.id, { behavior: "deny" });
    await expect(answer).resolves.toMatchObject({ behavior: "deny" });
  });

  it("changes nothing about approvals once sharing has ended", async () => {
    const { manager, service, shareId } = await shared();
    await service.revoke(shareId);
    const { request, answer } = await askToRun(manager);
    expect(request.metadata?.workspaceShare).toBeUndefined();
    await manager.respondToPermission(AGENT, request.id, { behavior: "allow" });
    await expect(answer).resolves.toMatchObject({ behavior: "allow" });
  });

  it.each(["auto", "acceptEdits", "bypassPermissions"])(
    "shares a chat in %s mode once the Owner accepts the warning",
    async (modeId) => {
      const { service } = await boot(modeId);
      await expect(service.create(AGENT)).rejects.toThrow("WORKSPACE_SHARE_CONFIRMATION_REQUIRED");
      await expect(service.create(AGENT, true)).resolves.toBeDefined();
    },
  );

  it("keeps taking messages after the Owner switches to a mode that does not ask", async () => {
    const { manager, guest } = await shared();
    await manager.setAgentMode(AGENT, "bypassPermissions", OWNER_CONNECTION_ACTOR);
    await expect(guest.prompt("go")).resolves.toBeUndefined();
  });

  it("ends when any device closes the chat tab", async () => {
    const { manager, service, port } = await shared();
    await closeTab(manager);
    await vi.waitFor(async () =>
      expect(await joinedState(service)).toMatchObject({
        state: "ended",
        endedReason: "chat_closed",
      }),
    );
    expect(port.codes).toEqual(["WORKSPACE_SHARE_ENDED"]);
  });

  it("ends when the tab of a chat released from memory is closed", async () => {
    const { manager, service, port } = await shared();
    await manager.closeAgent(AGENT);
    await manager.flush();
    await closeTab(manager);
    await vi.waitFor(async () =>
      expect(await joinedState(service)).toMatchObject({ endedReason: "chat_closed" }),
    );
    expect(port.codes).toEqual(["WORKSPACE_SHARE_ENDED"]);
  });

  it("stays shared when a tab is reopened or only other labels change", async () => {
    const { manager, service, port } = await shared();
    await manager.updateAgentMetadata(AGENT, {
      labels: { "amble.chat.visibility": '{"visible":true,"changeId":"2"}' },
    });
    await manager.updateAgentMetadata(AGENT, { title: "Renamed" });
    await service.sweep();
    expect(port.codes).toEqual([]);
  });

  it("ends when the chat is archived", async () => {
    const { manager, service, port } = await shared();
    await manager.archiveAgent(AGENT);
    await vi.waitFor(async () =>
      expect(await joinedState(service)).toMatchObject({
        state: "ended",
        endedReason: "chat_archived",
      }),
    );
    expect(port.codes).toEqual(["WORKSPACE_SHARE_ENDED"]);
  });

  it("survives the host releasing an idle chat's memory, and still shows its history", async () => {
    const { manager, service, link, guest, port } = await shared();
    await guest.prompt("please finish");
    await vi.waitFor(() => expect(words(port.items())).toHaveLength(2));
    await manager.closeAgent(AGENT);
    await manager.flush();
    await service.sweep();
    expect((await joinedState(service))?.state).toBe("live");
    const later = guestPort();
    (await service.join(link, later)).start();
    await vi.waitFor(() => expect(words(later.items())).toHaveLength(2));
  });
});
