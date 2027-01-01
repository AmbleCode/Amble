import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PARENT_AGENT_ID_LABEL, PARENT_SERVER_ID_LABEL } from "@getpaseo/protocol/agent-labels";
import {
  AGENT_PROTECTION_KEYS,
  DEFAULT_AGENT_PROTECTIONS,
  type AgentProtectionKey,
  type AgentProtections,
} from "@getpaseo/protocol/agent-protections";
import type { StoredSchedule } from "@getpaseo/protocol/schedule/types";
import { createTestLogger } from "../../../test-utils/test-logger.js";
import { createProviderSnapshotManagerStub } from "../../../server/test-utils/session-stubs.js";
import { AgentManager } from "../../../server/agent/agent-manager.js";
import { AgentStorage } from "../../../server/agent/agent-storage.js";
import { ProviderSnapshotManager } from "../../../server/agent/provider-snapshot-manager.js";
import type {
  AgentCapabilityFlags,
  AgentClient,
  AgentPermissionRequest,
  AgentPermissionResponse,
  AgentSession,
  AgentSessionConfig,
  AgentStreamEvent,
} from "../../../server/agent/agent-sdk-types.js";
import { setAmbleOwnAgent } from "../amble-permissions/index.js";
import { createAmbleToolCatalog } from "../../../server/agent/tools/paseo-tools.js";
import type { ToolHosts } from "../../../server/agent/host-operations/index.js";
import type { ScheduleService } from "../../../server/schedule/service.js";
import { CROSS_HOST_CHILD_LABEL_PREFIX } from "../../cross-host/cross-host-agent-bridge/composition.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const HERE = "srv_here";
const MAC = "srv_mac";
const CAPS: AgentCapabilityFlags = {
  supportsStreaming: false,
  supportsSessionPersistence: false,
  supportsSessionListing: false,
  supportsDynamicModes: true,
  supportsMcpServers: false,
  supportsReasoning: false,
  supportsModelSelection: false,
  supportsThinkingSelection: false,
};

class Session implements AgentSession {
  readonly capabilities = CAPS;
  readonly provider: string;
  currentModeId: string | null;
  readonly pending = new Map<string, AgentPermissionRequest>();
  readonly responded: AgentPermissionResponse[] = [];
  private readonly listeners = new Set<(event: AgentStreamEvent) => void>();

  constructor(
    readonly id: string,
    readonly config: AgentSessionConfig,
  ) {
    this.provider = config.provider;
    this.currentModeId = config.modeId ?? null;
  }

  async run() {}
  async startTurn() {
    const turnId = `${this.id}-turn`;
    this.emit({ type: "turn_started", provider: this.provider, turnId });
    this.emit({ type: "turn_completed", provider: this.provider, turnId });
    return { turnId };
  }
  async *stream(): AsyncGenerator<AgentStreamEvent> {
    yield { type: "turn_completed", provider: this.provider };
  }
  async interrupt() {}
  async close() {}
  subscribe(listener: (event: AgentStreamEvent) => void) {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  ask(request: Partial<AgentPermissionRequest> & { id: string }) {
    const full: AgentPermissionRequest = {
      provider: this.provider,
      name: "Bash",
      kind: "tool",
      input: { command: "echo hi" },
      ...request,
    };
    this.pending.set(full.id, full);
    this.emit({
      type: "permission_requested",
      provider: this.provider,
      request: full,
    });
  }
  getPendingPermissions() {
    return Array.from(this.pending.values());
  }
  async respondToPermission(requestId: string, response: AgentPermissionResponse) {
    this.pending.delete(requestId);
    this.responded.push(response);
    this.emit({
      type: "permission_resolved",
      provider: this.provider,
      requestId,
      resolution: response,
    });
  }
  async getRuntimeInfo() {
    return {
      provider: this.provider,
      sessionId: this.id,
      model: null,
      modeId: this.currentModeId,
    };
  }
  async getAvailableModes() {
    return MODES[this.provider] ?? [];
  }
  async getCurrentMode() {
    return this.currentModeId;
  }
  async setMode(modeId: string) {
    this.currentModeId = modeId;
  }
  async applyOptions() {}
  describePersistence() {
    return null;
  }
  private emit(event: AgentStreamEvent) {
    for (const listener of this.listeners) listener(event);
  }
}

const MODES: Record<string, Array<{ id: string; label: string }>> = {
  claude: ["plan", "default", "acceptEdits", "bypassPermissions"].map((id) => ({
    id,
    label: id,
  })),
  pi: [],
};

class Client implements AgentClient {
  readonly capabilities = CAPS;
  readonly sessions: Session[] = [];
  constructor(readonly provider: string) {}
  async createSession(config: AgentSessionConfig) {
    const session = new Session(`${this.provider}-${this.sessions.length}`, config);
    this.sessions.push(session);
    return session;
  }
  async resumeSession(): Promise<AgentSession> {
    throw new Error("not used");
  }
  async fetchCatalog() {
    return { models: [], modes: MODES[this.provider] ?? [] };
  }
  async listModels() {
    return [];
  }
  async isAvailable() {
    return true;
  }
}

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
  setAmbleOwnAgent(null);
  while (cleanups.length > 0) await cleanups.pop()!();
});

const switches = (value: boolean) =>
  Object.fromEntries(AGENT_PROTECTION_KEYS.map((key) => [key, value])) as AgentProtections;

async function createHarness() {
  // Only the owner has written into these chats, so they may start work on another computer.
  setAmbleOwnAgent(async () => true);
  const logger = createTestLogger();
  const workdir = await createTempDir("agent-protections-gate-", { cleanup: "manual" });
  const agentStorage = new AgentStorage(join(workdir, "agents"), logger);
  const clients = { claude: new Client("claude"), pi: new Client("pi") };
  // The switches in force, as the host reads them: the last catalog made sets them.
  let inForce = switches(true);
  const agentManager = new AgentManager({
    agentProtections: () => inForce,
    clients,
    registry: agentStorage,
    logger,
  });
  const snapshots = new ProviderSnapshotManager({
    logger,
    extraClients: clients,
  });
  const providers = createProviderSnapshotManagerStub();
  providers.listRegisteredProviderIds.mockReturnValue(Object.keys(clients));
  providers.hasProvider.mockImplementation((provider) => provider in clients);
  providers.classifyMode.mockImplementation((input) => snapshots.classifyMode(input));
  providers.resolveCreateConfig.mockImplementation((input) => snapshots.resolveCreateConfig(input));
  cleanups.push(async () => {
    snapshots.destroy();
    await agentManager.flush();
    await agentStorage.flush();
    await removeTempDir(workdir);
  });

  const spawn = (
    modeId: string,
    options: { parentId?: string; labels?: Record<string, string> } = {},
  ) =>
    agentManager.createAgent({ provider: "claude", cwd: workdir, modeId }, undefined, {
      workspaceId: "wks_1",
      labels: {
        ...(options.parentId ? { [PARENT_AGENT_ID_LABEL]: options.parentId } : {}),
        ...options.labels,
      },
    });

  const remote = {
    findWorkspace: vi.fn(async () => ({
      id: "wks_mac",
      workspaceDirectory: "/Users/me/app",
    })),
    createAgent: vi.fn(async (input: { config: { modeId?: string } }) => ({
      id: "mac-helper",
      provider: "claude",
      status: "running",
      cwd: "/Users/me/app",
      workspaceId: "wks_mac",
      currentModeId: input.config.modeId ?? null,
      availableModes: [],
    })),
    fetchAgent: vi.fn(
      async (): Promise<{ agent: { labels: Record<string, string> } } | null> => null,
    ),
  };
  const hosts: ToolHosts = {
    directory: async () => ({
      self: { serverId: HERE, label: "Here" },
      hosts: [],
    }),
    use: (_serverId, action) => action(remote as never),
  };
  const bridge = {
    requestAgent: vi.fn(async (request: { requestId: string }) => ({
      requestId: request.requestId,
      status: "ok" as const,
    })),
  };

  /**
   * Switches named in `off` are turned off and the rest are on, unless the Owner saved nothing
   * ("defaults").
   */
  const catalog = (
    callerAgentId: string,
    off: AgentProtectionKey[] | "defaults" = [],
    scheduleService?: ScheduleService,
  ) => {
    const chosen: AgentProtections =
      off === "defaults"
        ? { ...DEFAULT_AGENT_PROTECTIONS }
        : { ...switches(true), ...Object.fromEntries(off.map((key) => [key, false])) };
    inForce = chosen;
    return createAmbleToolCatalog({
      agentManager,
      agentStorage,
      providerSnapshotManager: providers.manager,
      callerAgentId,
      serverId: HERE,
      scheduleService,
      hosts: () => hosts,
      crossHostAgentBridge: bridge as never,
      agentProtections: () => chosen,
      agentSubscriptions: () => ({ subscribe: async () => {} }) as never,
      ensureWorkspaceForCreate: async () => "wks_created",
      logger,
    });
  };

  /** The tool's refusal, whether it threw or answered with an error result. */
  const refused = async (call: Promise<{ isError?: boolean }>): Promise<boolean> => {
    try {
      return (await call).isError === true;
    } catch {
      return true;
    }
  };

  return {
    workdir,
    clients,
    agentManager,
    spawn,
    catalog,
    remote,
    bridge,
    refused,
    providers,
  };
}

const onMac = (settings?: Record<string, unknown>, labels?: Record<string, string>) => ({
  serverId: MAC,
  workspaceId: "wks_mac",
  provider: "claude/sonnet",
  title: "Build on the Mac",
  initialPrompt: "Build the release",
  subscribe: false,
  ...(settings ? { settings } : {}),
  ...(labels ? { labels } : {}),
});

const crossHostCreate = (extra: Record<string, unknown> = {}) => ({
  operation: "create",
  serverId: MAC,
  projectId: "prj",
  workspaceId: "wks_mac",
  provider: "claude",
  prompt: "Build the release",
  ...extra,
});

describe("helpers on another computer", () => {
  it.each(["default", "bypassPermissions"])(
    "start within the creator's own freedom (%s) with every protection on",
    async (modeId) => {
      const h = await createHarness();
      const caller = await h.spawn(modeId);
      const tools = h.catalog(caller.id);

      expect(await h.refused(tools.executeTool("create_agent", onMac()))).toBe(false);
      expect(h.remote.createAgent).toHaveBeenLastCalledWith(
        expect.objectContaining({
          config: expect.objectContaining({ modeId }),
          labels: {
            [PARENT_AGENT_ID_LABEL]: caller.id,
            [PARENT_SERVER_ID_LABEL]: HERE,
          },
        }),
      );
      expect(await h.refused(tools.executeTool("create_agent", onMac({ modeId: "plan" })))).toBe(
        false,
      );

      expect(await h.refused(tools.executeTool("cross_host_agent", crossHostCreate()))).toBe(false);
      expect(h.bridge.requestAgent).toHaveBeenCalledTimes(1);
    },
  );

  it("sends a constrained creator's mode with a cross-computer helper that names none", async () => {
    const h = await createHarness();
    const caller = await h.spawn("default");
    await h.catalog(caller.id).executeTool("cross_host_agent", crossHostCreate());
    expect(h.bridge.requestAgent).toHaveBeenLastCalledWith(
      expect.objectContaining({ settings: { modeId: "default" } }),
      expect.anything(),
    );
    await h
      .catalog(caller.id, ["limitHelperFreedom"])
      .executeTool("cross_host_agent", crossHostCreate());
    // Taking the creator's mode is a default, not a limit, so it holds with the switch off.
    expect(h.bridge.requestAgent).toHaveBeenLastCalledWith(
      expect.objectContaining({ settings: { modeId: "default" } }),
      expect.anything(),
    );
  });
});

describe("limitHelperFreedom", () => {
  it("holds a helper on a connected computer to its creator, and can be turned off", async () => {
    const h = await createHarness();
    const caller = await h.spawn("plan");
    const wider = onMac({ modeId: "bypassPermissions" });
    expect(await h.refused(h.catalog(caller.id).executeTool("create_agent", wider))).toBe(true);
    expect(h.remote.createAgent).not.toHaveBeenCalled();

    const off = h.catalog(caller.id, ["limitHelperFreedom"]);
    expect(await h.refused(off.executeTool("create_agent", wider))).toBe(false);
    expect(h.remote.createAgent).toHaveBeenCalledTimes(1);
  });

  it("does not rank another computer's mode from this computer's catalog", async () => {
    const h = await createHarness();
    const caller = await h.spawn("plan");
    h.providers.listModes.mockResolvedValue([
      { id: "read-only", label: "Read only", permissionTier: "planning" },
    ]);
    const call = crossHostCreate({
      provider: "claude",
      settings: { modeId: "read-only" },
    });
    expect(await h.refused(h.catalog(caller.id).executeTool("cross_host_agent", call))).toBe(true);
    expect(h.providers.listModes).not.toHaveBeenCalled();
    expect(h.bridge.requestAgent).not.toHaveBeenCalled();
  });

  it("refuses an unnamed mode on another provider, and can be turned off", async () => {
    const h = await createHarness();
    const caller = await h.spawn("default");
    const args = {
      provider: "pi/model",
      title: "Helper",
      initialPrompt: "Look",
    };
    expect(await h.refused(h.catalog(caller.id).executeTool("create_agent", args))).toBe(true);
    const off = h.catalog(caller.id, ["limitHelperFreedom"]);
    expect(await h.refused(off.executeTool("create_agent", args))).toBe(false);
  });

  it("lets a helper have more freedom than its creator when off", async () => {
    const h = await createHarness();
    const caller = await h.spawn("plan");
    const child = await h.spawn("plan", { parentId: caller.id });
    const off = h.catalog(caller.id, ["limitHelperFreedom"]);
    const attempts: Array<[string, Record<string, unknown>]> = [
      [
        "create_agent",
        {
          provider: "claude/sonnet",
          title: "x",
          initialPrompt: "go",
          settings: { modeId: "bypassPermissions" },
        },
      ],
      ["set_agent_mode", { agentId: child.id, modeId: "bypassPermissions" }],
      ["cross_host_agent", crossHostCreate({ settings: { modeId: "bypassPermissions" } })],
    ];
    for (const [tool, args] of attempts) {
      expect(await h.refused(off.executeTool(tool, args)), tool).toBe(false);
    }
  });

  it("never lets an agent raise its own freedom when off", async () => {
    const h = await createHarness();
    const caller = await h.spawn("plan");
    const off = h.catalog(caller.id, ["limitHelperFreedom", "manageOwnAgentsOnly"]);
    const attempts: Array<[string, Record<string, unknown>]> = [
      ["set_agent_mode", { agentId: caller.id, modeId: "bypassPermissions" }],
      ["update_agent", { agentId: caller.id, settings: { modeId: "bypassPermissions" } }],
      ["update_agent", { agentId: caller.id, settings: { features: { auto_accept: true } } }],
    ];
    for (const [tool, args] of attempts) {
      expect(await h.refused(off.executeTool(tool, args)), tool).toBe(true);
    }
    expect(h.agentManager.getAgent(caller.id)?.currentModeId).toBe("plan");
  });
});

describe("with nothing saved", () => {
  it("lets a helper and another chat be managed, and keeps the rules that stay on", async () => {
    const h = await createHarness();
    const caller = await h.spawn("default");
    const stranger = await h.spawn("default");
    h.clients.claude.sessions[1]!.ask({ id: "theirs" });
    await h.agentManager.flush();
    const tools = h.catalog(caller.id, "defaults");

    const helper = { provider: "pi/model", title: "Helper", initialPrompt: "Look" };
    expect(await h.refused(tools.executeTool("create_agent", helper))).toBe(false);
    const rename = { agentId: stranger.id, name: "Renamed" };
    expect(await h.refused(tools.executeTool("update_agent", rename))).toBe(false);

    const raise = { agentId: caller.id, modeId: "bypassPermissions" };
    expect(await h.refused(tools.executeTool("set_agent_mode", raise))).toBe(true);
    const answer = { agentId: stranger.id, requestId: "theirs", response: { behavior: "allow" } };
    expect(await h.refused(tools.executeTool("respond_to_permission", answer))).toBe(true);
    const label = { agentId: caller.id, labels: { "amble.schedule-id": "1" } };
    expect(await h.refused(tools.executeTool("update_agent", label))).toBe(true);
  });
});

describe("manageOwnAgentsOnly", () => {
  it("limits changes to the caller and agents it started, and can be turned off", async () => {
    const h = await createHarness();
    const caller = await h.spawn("default");
    const child = await h.spawn("default", { parentId: caller.id });
    const grandchild = await h.spawn("default", { parentId: child.id });
    const stranger = await h.spawn("default");
    const tools = h.catalog(caller.id);
    for (const agentId of [caller.id, child.id, grandchild.id]) {
      expect(await h.refused(tools.executeTool("update_agent", { agentId, name: "Renamed" }))).toBe(
        false,
      );
    }
    const rename = { agentId: stranger.id, name: "Renamed" };
    const tighten = { agentId: stranger.id, modeId: "plan" };
    expect(await h.refused(tools.executeTool("update_agent", rename))).toBe(true);
    expect(await h.refused(tools.executeTool("set_agent_mode", tighten))).toBe(true);
    expect(
      await h.refused(
        tools.executeTool("switch_agent_account", {
          agentId: stranger.id,
          provider: "pi",
        }),
      ),
    ).toBe(true);

    const off = h.catalog(caller.id, ["manageOwnAgentsOnly"]);
    expect(await h.refused(off.executeTool("update_agent", rename))).toBe(false);
    expect(await h.refused(off.executeTool("set_agent_mode", tighten))).toBe(false);
  });
});

describe("approveOwnAgentsOnly", () => {
  const answer = (agentId: string, requestId: string, response: Record<string, unknown>) => ({
    agentId,
    requestId,
    response,
  });

  async function listed(tools: ReturnType<Awaited<ReturnType<typeof createHarness>>["catalog"]>) {
    const result = await tools.executeTool("list_pending_permissions", {});
    return (
      result.structuredContent as { permissions: Array<{ agentId: string }> }
    ).permissions.map((entry) => entry.agentId);
  }

  it("limits approvals to agents the caller started, and can be turned off", async () => {
    const h = await createHarness();
    const caller = await h.spawn("default");
    const child = await h.spawn("default", { parentId: caller.id });
    const stranger = await h.spawn("default");
    h.clients.claude.sessions[1]!.ask({ id: "mine" });
    h.clients.claude.sessions[2]!.ask({ id: "theirs" });
    await h.agentManager.flush();
    const tools = h.catalog(caller.id);
    expect(await listed(tools)).toEqual([child.id]);
    const theirs = answer(stranger.id, "theirs", { behavior: "allow" });
    expect(await h.refused(tools.executeTool("respond_to_permission", theirs))).toBe(true);
    expect(
      await h.refused(
        tools.executeTool("respond_to_permission", answer(child.id, "mine", { behavior: "allow" })),
      ),
    ).toBe(false);

    const off = h.catalog(caller.id, ["approveOwnAgentsOnly"]);
    expect(await listed(off)).toEqual([stranger.id]);
    expect(await h.refused(off.executeTool("respond_to_permission", theirs))).toBe(false);
  });

  it("stops a plan-mode agent approving for an agent it did not start", async () => {
    const h = await createHarness();
    const caller = await h.spawn("plan");
    const stranger = await h.spawn("default");
    h.clients.claude.sessions[1]!.ask({ id: "theirs" });
    await h.agentManager.flush();
    const call = answer(stranger.id, "theirs", { behavior: "allow" });
    expect(await h.refused(h.catalog(caller.id).executeTool("respond_to_permission", call))).toBe(
      true,
    );
    expect(h.clients.claude.sessions[1]!.responded).toEqual([]);
    const off = h.catalog(caller.id, ["approveOwnAgentsOnly"]);
    expect(await h.refused(off.executeTool("respond_to_permission", call))).toBe(false);
    expect(h.clients.claude.sessions[1]!.responded).toEqual([{ behavior: "allow" }]);
  });

  const grants: Array<[string, Partial<AgentPermissionRequest>, Record<string, unknown>]> = [
    ["a plan that starts editing", { kind: "plan", name: "ExitPlanMode" }, { behavior: "allow" }],
    ["a lasting rule", {}, { behavior: "allow", updatedPermissions: [{ type: "addRules" }] }],
    ["an always choice", {}, { behavior: "allow", selectedActionId: "allow_always" }],
    ["a mode switch", { kind: "mode" }, { behavior: "allow" }],
    ["a rewritten command", {}, { behavior: "allow", updatedInput: { command: "other" } }],
  ];

  it.each(grants)(
    "does not let a plan-mode agent approve %s for its helper",
    async (_label, request, response) => {
      const h = await createHarness();
      const caller = await h.spawn("plan");
      const child = await h.spawn("plan", { parentId: caller.id });
      h.clients.claude.sessions[1]!.ask({ ...request, id: "grant" });
      await h.agentManager.flush();
      const call = answer(child.id, "grant", response);
      expect(await h.refused(h.catalog(caller.id).executeTool("respond_to_permission", call))).toBe(
        true,
      );
      expect(h.clients.claude.sessions[1]!.responded).toEqual([]);
      const off = h.catalog(caller.id, ["approveOwnAgentsOnly"]);
      expect(await h.refused(off.executeTool("respond_to_permission", call))).toBe(false);
    },
  );

  it("still lets the caller deny, and an unattended caller approve", async () => {
    const h = await createHarness();
    const planner = await h.spawn("plan");
    const child = await h.spawn("plan", { parentId: planner.id });
    h.clients.claude.sessions[1]!.ask({ id: "no", kind: "plan" });
    await h.agentManager.flush();
    expect(
      await h.refused(
        h
          .catalog(planner.id)
          .executeTool("respond_to_permission", answer(child.id, "no", { behavior: "deny" })),
      ),
    ).toBe(false);

    const free = await h.spawn("bypassPermissions");
    const worker = await h.spawn("plan", { parentId: free.id });
    h.clients.claude.sessions[3]!.ask({ id: "yes", kind: "plan" });
    await h.agentManager.flush();
    expect(
      await h.refused(
        h
          .catalog(free.id)
          .executeTool("respond_to_permission", answer(worker.id, "yes", { behavior: "allow" })),
      ),
    ).toBe(false);
  });

  const crossHostRespond = (extra: Record<string, unknown> = {}) => ({
    operation: "respond",
    serverId: MAC,
    projectId: "prj",
    workspaceId: "wks_mac",
    agentId: "mac-helper",
    permissionRequestId: "req",
    response: { behavior: "allow" },
    ...extra,
  });
  const link = {
    [`${CROSS_HOST_CHILD_LABEL_PREFIX}one`]: JSON.stringify({
      serverId: MAC,
      agentId: "mac-helper",
    }),
  };

  it("applies to approvals sent to another computer", async () => {
    const h = await createHarness();
    const stranger = await h.spawn("default");
    expect(
      await h.refused(h.catalog(stranger.id).executeTool("cross_host_agent", crossHostRespond())),
    ).toBe(true);
    expect(h.bridge.requestAgent).not.toHaveBeenCalled();
    expect(
      await h.refused(
        h
          .catalog(stranger.id, ["approveOwnAgentsOnly"])
          .executeTool("cross_host_agent", crossHostRespond()),
      ),
    ).toBe(false);
  });

  it("follows lineage to a helper started through cross_host_agent", async () => {
    const h = await createHarness();
    const caller = await h.spawn("default", { labels: link });
    const tools = h.catalog(caller.id);
    expect(await h.refused(tools.executeTool("cross_host_agent", crossHostRespond()))).toBe(false);
    const choice = crossHostRespond({
      response: { behavior: "allow", selectedActionId: "implement" },
    });
    expect(await h.refused(tools.executeTool("cross_host_agent", choice))).toBe(true);
  });

  it("follows lineage to a helper started on a connected computer", async () => {
    const h = await createHarness();
    const caller = await h.spawn("default");
    h.remote.fetchAgent.mockResolvedValue({
      agent: {
        labels: {
          [PARENT_AGENT_ID_LABEL]: caller.id,
          [PARENT_SERVER_ID_LABEL]: HERE,
        },
      },
    });
    expect(
      await h.refused(h.catalog(caller.id).executeTool("cross_host_agent", crossHostRespond())),
    ).toBe(false);
  });
});

describe("protectOwnerSchedules", () => {
  const owners: StoredSchedule = {
    id: "owners",
    name: "Nightly",
    prompt: "Review",
    cadence: { type: "cron", expression: "0 9 * * *" },
    target: { type: "new-agent", config: { provider: "claude", cwd: "." } },
    status: "paused",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    nextRunAt: null,
    lastRunAt: null,
    pausedAt: null,
    expiresAt: null,
    maxRuns: null,
    runs: [],
  };

  it.each([
    ["update_schedule", { id: "owners", prompt: "Something else" }],
    ["resume_schedule", { id: "owners" }],
    ["run_schedule_once", { id: "owners" }],
  ])("keeps %s within the caller's freedom, and can be turned off", async (tool, args) => {
    const h = await createHarness();
    const caller = await h.spawn("plan");
    const service = {
      inspect: vi.fn(async () => owners),
      update: vi.fn(async () => owners),
      resume: vi.fn(async () => owners),
      runOnce: vi.fn(async () => owners),
    };
    const tools = h.catalog(caller.id, [], service as unknown as ScheduleService);
    expect(await h.refused(tools.executeTool(tool, args))).toBe(true);
    expect(service.update).not.toHaveBeenCalled();
    expect(service.resume).not.toHaveBeenCalled();
    expect(service.runOnce).not.toHaveBeenCalled();

    const off = h.catalog(
      caller.id,
      ["protectOwnerSchedules"],
      service as unknown as ScheduleService,
    );
    expect(await h.refused(off.executeTool(tool, args))).toBe(false);
  });
});

describe("protectInternalLabels", () => {
  it("refuses internal labels the caller supplies, and can be turned off", async () => {
    const h = await createHarness();
    const caller = await h.spawn("default");
    const tools = h.catalog(caller.id);
    const off = h.catalog(caller.id, ["protectInternalLabels"]);
    for (const key of [
      "amble.keys.autoFailover",
      "LYRE.dispatch.max-workers",
      "amble.schedule-id",
    ]) {
      const args = { agentId: caller.id, labels: { [key]: "1" } };
      expect(await h.refused(tools.executeTool("update_agent", args)), key).toBe(true);
      expect(await h.refused(off.executeTool("update_agent", args)), key).toBe(false);
    }
    expect(
      await h.refused(
        tools.executeTool("create_agent", onMac(undefined, { "amble.keys.order": "[]" })),
      ),
    ).toBe(true);
    expect(
      await h.refused(
        tools.executeTool("update_agent", {
          agentId: caller.id,
          labels: { role: "worker", "amble.dispatch.ownership": "[]" },
        }),
      ),
    ).toBe(false);
  });

  it("lets a caller only tighten the key-switch and limit labels on its helper", async () => {
    const h = await createHarness();
    const caller = await h.spawn("default");
    const tools = h.catalog(caller.id);
    const set = (labels: Record<string, string>) =>
      h.refused(tools.executeTool("update_agent", { agentId: caller.id, labels }));
    expect(await set({ "amble.keys.autoFailover": "false" })).toBe(false);
    expect(await set({ "amble.limits.policy": "ask" })).toBe(false);
    expect(await set({ "amble.keys.autoFailover": "true" })).toBe(true);
    expect(await set({ "amble.limits.policy": "switch" })).toBe(true);
  });

  it("keeps who-started-whom labels closed while a lineage protection is on", async () => {
    const h = await createHarness();
    const caller = await h.spawn("default");
    const forged = {
      agentId: caller.id,
      labels: { [`${CROSS_HOST_CHILD_LABEL_PREFIX}x`]: "{}" },
    };
    for (const stillOn of ["manageOwnAgentsOnly", "approveOwnAgentsOnly"] as const) {
      const off = (["manageOwnAgentsOnly", "approveOwnAgentsOnly"] as const).filter(
        (key) => key !== stillOn,
      );
      const tools = h.catalog(caller.id, ["protectInternalLabels", ...off]);
      expect(await h.refused(tools.executeTool("update_agent", forged)), stillOn).toBe(true);
    }
    const allOff = h.catalog(caller.id, [
      "protectInternalLabels",
      "manageOwnAgentsOnly",
      "approveOwnAgentsOnly",
    ]);
    expect(await h.refused(allOff.executeTool("update_agent", forged))).toBe(false);
  });
});

describe("the switches themselves", () => {
  it("are not reachable through any agent tool", async () => {
    const h = await createHarness();
    const caller = await h.spawn("bypassPermissions");
    const names = [...h.catalog(caller.id).tools.keys()];
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((name) => /protection|security/i.test(name))).toEqual([]);
  });
});
