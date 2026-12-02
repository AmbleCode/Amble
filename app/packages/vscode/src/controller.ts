import { createHmac, randomBytes } from "node:crypto";
import type {
  AgentDto,
  HostConnectionInput,
  HostEvent,
  HostService,
  TimelineDto,
} from "./contracts";
import type { ViewAction, ViewState, ViewUpdate } from "./view";

function operationCode(error: unknown): string {
  if (error && typeof error === "object" && "code" in error && typeof error.code === "string")
    return error.code;
  return "AMBLE_OPERATION_FAILED";
}

export interface ControllerDependencies {
  publish(update: ViewUpdate): void;
  chooseConnection(): Promise<HostConnectionInput | undefined>;
  chooseModel(providerId: string): Promise<string | undefined>;
  trusted(): boolean;
  /** Use the native shared-selection owner's existing opaque scope when composed there. */
  scopeKey?(): string | undefined;
  /** The dedicated Agents extension lists all agents the selected host authorizes. */
  listAllAgents?: boolean;
  confirmArchive?(name: string): Promise<boolean>;
}

const emptyState = (): ViewState => ({
  connection: "offline",
  workspaces: [],
  agents: [],
  providers: [],
});

/** Presentation coordinator; all host operations retain their existing authority. */
export class CompanionController {
  private readonly scopeSecret = randomBytes(32);
  private state: ViewState = emptyState();
  private agents = new Map<string, AgentDto>();
  private revision = 0;
  private actionVersion = 0;
  private modelVersion = 0;
  private catalogVersions = new Map<string, number>();
  private orchestrationVersion = 0;
  private disposed = false;
  private disposal?: Promise<void>;
  private connectionVersion = 0;
  private permissionWrites = new Set<string>();
  private busyOperation = 0;
  private unsubscribe: () => void;

  constructor(
    private readonly host: HostService,
    private readonly deps: ControllerDependencies,
  ) {
    this.state.allAgents = deps.listAllAgents === true;
    this.unsubscribe = host.subscribe((event) => this.receive(event));
  }

  snapshot(): ViewState {
    return structuredClone(this.state);
  }
  publish(): void {
    if (!this.disposed) this.deps.publish({ type: "state", state: this.snapshot() });
  }
  connectionFailed(): void {
    if (this.disposed) return;
    this.failure("AMBLE_HOST_CONNECT_FAILED");
    this.publish();
  }

  private receive(event: HostEvent): void {
    if (this.disposed) return;
    if (event.type === "state") {
      this.state.connection = "offline";
      if (event.state.status === "connected") this.state.connection = "online";
      else if (event.state.status === "connecting") this.state.connection = "connecting";
      if (this.state.connection !== "online") {
        ++this.revision;
        ++this.busyOperation;
        this.state.busy = false;
      }
    } else if (event.type === "error") {
      this.failure(event.code);
    } else if (event.type === "agent") {
      if (!this.agents.has(event.agent.id) && !this.state.allAgents) return;
      this.agents.set(event.agent.id, event.agent);
      this.projectAgents();
    } else if (event.type === "agentRemoved") {
      this.agents.delete(event.agentId);
      if (this.state.selectedAgentId === event.agentId) {
        this.state.selectedAgentId = undefined;
        this.state.timeline = undefined;
      }
      this.projectAgents();
    } else if (event.type === "timeline") {
      this.applyTimeline(event.timeline);
    }
    this.publish();
  }

  private applyTimeline(timeline: TimelineDto): void {
    if (timeline.agentId !== this.state.selectedAgentId) return;
    this.state.timeline = timeline;
  }

  private projectAgents(): void {
    this.state.agents = [...this.agents.values()];
  }

  private failure(code: string): void {
    const localFailure =
      code === "AMBLE_LOCAL_HOST_UNAVAILABLE" || code === "AMBLE_LOCAL_OWNER_UNAVAILABLE";
    const denied = /AUTH|DENIED|PERMISSION|FORBIDDEN|TRUST/.test(code);
    this.state.detail =
      "The operation could not complete. Check the connection and refresh before retrying.";
    if (denied)
      this.state.detail =
        "Access was denied. Check this host's permissions and workspace trust, then reconnect or refresh.";
    if (localFailure)
      this.state.detail =
        "No running local Amble host with matching owner access was found. Start Amble or the CLI host, then select its Amble home folder and reconnect.";
    if (code === "AMBLE_AGENT_ARCHIVED")
      this.state.detail =
        "This conversation is archived. You can read its history or choose an active agent to continue.";
    if (code === "DAEMON_UPDATE_REQUIRED")
      this.state.detail = "Update the selected Amble host to use this runtime setting.";
    if (code === "AMBLE_HOST_SETTING_REJECTED")
      this.state.detail =
        "The provider rejected this setting. Review this agent in Studio before retrying.";
    if (code === "AMBLE_HOST_INVALID_SETTING")
      this.state.detail =
        "This setting is unavailable for the selected agent. Refresh its choices before retrying.";
    // A denied operation does not pretend that an established transport is offline.
    if (this.host.getState().status !== "connected")
      this.state.connection = denied ? "denied" : "error";
  }

  private requireTrusted(): void {
    if (!this.deps.trusted())
      throw Object.assign(new Error("Workspace trust is required."), {
        code: "AMBLE_WORKSPACE_TRUST_REQUIRED",
      });
  }

  private requireAgent(agentId: string): AgentDto {
    const agent = this.agents.get(agentId);
    if (
      !agent ||
      this.state.selectedAgentId !== agentId ||
      agent.workspaceId !== (this.state.selectedWorkspaceId ?? null)
    ) {
      throw Object.assign(new Error("Select an agent in this workspace."), {
        code: "AMBLE_AGENT_SELECTION_DENIED",
      });
    }
    return agent;
  }

  private requireWritableAgent(agentId: string): AgentDto {
    const agent = this.requireAgent(agentId);
    if (agent.archivedAt)
      throw Object.assign(new Error("Archived conversations are read-only."), {
        code: "AMBLE_AGENT_ARCHIVED",
      });
    return agent;
  }

  async connect(): Promise<void> {
    this.requireTrusted();
    const version = ++this.connectionVersion;
    const selected = await this.deps.chooseConnection();
    if (!selected || this.disposed || version !== this.connectionVersion) return;
    await this.connectInput(selected);
  }

  /** Native shared selection; opening another view never opens another chooser. */
  async connectInput(selected: HostConnectionInput): Promise<void> {
    if (this.disposed) return;
    const version = ++this.connectionVersion;
    this.requireTrusted();
    ++this.revision;
    this.agents.clear();
    this.state = emptyState();
    this.state.hostScope =
      this.deps.scopeKey?.() ??
      createHmac("sha256", this.scopeSecret)
        .update(
          JSON.stringify([
            selected.admitted?.serverId ?? null,
            selected.local?.home ?? null,
            selected.local?.socketPath ?? null,
            selected.url,
          ]),
        )
        .digest("hex");
    this.state.allAgents = this.deps.listAllAgents === true;
    this.publish();
    try {
      await this.host.connect(selected);
      if (!this.disposed && version === this.connectionVersion) await this.refresh();
    } catch (error) {
      if (!this.disposed && version === this.connectionVersion) {
        this.failure(operationCode(error));
        this.publish();
      }
    }
  }

  async disconnect(): Promise<void> {
    const version = ++this.connectionVersion;
    ++this.revision;
    ++this.busyOperation;
    await this.host.disconnect();
    if (this.disposed || version !== this.connectionVersion) return;
    this.agents.clear();
    this.state = emptyState();
    this.state.allAgents = this.deps.listAllAgents === true;
    this.publish();
  }

  async refresh(): Promise<void> {
    if (this.host.getState().status !== "connected" || this.disposed) {
      this.publish();
      return;
    }
    const revision = ++this.revision;
    const [workspaces, providers] = await Promise.all([
      this.host.listWorkspaces(),
      this.host.listProviders(),
    ]);
    if (revision !== this.revision || this.disposed) return;
    this.state.workspaces = workspaces;
    this.state.providers = providers;
    this.state.selectedProviderId =
      providers.find(
        (provider) => provider.available && provider.id === this.state.selectedProviderId,
      )?.id ?? providers.find((provider) => provider.available)?.id;
    await this.loadModels();
    if (revision !== this.revision || this.disposed) return;
    const workspaceId =
      workspaces.find((workspace) => workspace.id === this.state.selectedWorkspaceId)?.id ??
      workspaces[0]?.id;
    this.state.detail = undefined;
    if (this.state.allAgents) {
      const agents = await this.host.listAgents();
      if (revision !== this.revision || this.disposed) return;
      this.agents = new Map(agents.map((agent) => [agent.id, agent]));
      this.state.selectedWorkspaceId = workspaceId;
      this.projectAgents();
      const selected =
        this.agents.get(this.state.selectedAgentId ?? "") ??
        agents.find((agent) => !agent.archivedAt);
      if (selected) await this.selectAgent(selected.id);
      else {
        this.state.selectedAgentId = undefined;
        this.state.timeline = undefined;
        this.publish();
      }
      return;
    }
    if (!workspaceId) {
      this.agents.clear();
      this.state.selectedWorkspaceId = undefined;
      this.state.selectedAgentId = undefined;
      this.state.timeline = undefined;
      this.projectAgents();
      this.publish();
      return;
    }
    await this.selectWorkspace(workspaceId);
  }

  private async selectWorkspace(workspaceId: string): Promise<void> {
    if (!this.state.workspaces.some((workspace) => workspace.id === workspaceId)) return;
    const revision = ++this.revision;
    const previousAgent = this.state.selectedAgentId;
    this.state.selectedWorkspaceId = workspaceId;
    this.state.selectedAgentId = undefined;
    this.state.timeline = undefined;
    ++this.busyOperation;
    this.state.busy = false;
    this.agents.clear();
    this.projectAgents();
    this.publish();
    await this.host.selectAgent(null);
    const agents = await this.host.listAgents(this.state.allAgents ? undefined : workspaceId);
    if (revision !== this.revision || this.disposed) return;
    this.agents = new Map(
      agents
        .filter((agent) => this.state.allAgents || agent.workspaceId === workspaceId)
        .map((agent) => [agent.id, agent]),
    );
    this.projectAgents();
    const agentId =
      this.agents.get(previousAgent ?? "")?.workspaceId === workspaceId
        ? previousAgent
        : agents.find((agent) => agent.workspaceId === workspaceId)?.id;
    if (agentId) await this.selectAgent(agentId);
    else this.publish();
  }

  private async selectAgent(agentId: string): Promise<void> {
    if (!this.agents.has(agentId)) return;
    const revision = ++this.revision;
    this.state.selectedAgentId = agentId;
    this.state.agentModels = undefined;
    if (this.state.allAgents)
      this.state.selectedWorkspaceId = this.agents.get(agentId)!.workspaceId ?? undefined;
    this.state.timeline = undefined;
    ++this.busyOperation;
    this.state.busy = false;
    this.projectAgents();
    this.publish();
    const timeline = await this.host.selectAgent(agentId);
    if (revision !== this.revision || this.disposed) return;
    if (timeline) this.applyTimeline(timeline);
    this.publish();
    const selected = this.agents.get(agentId);
    if (selected) void this.loadAgentModels(selected.provider, revision);
  }

  private async loadAgentModels(provider: string, revision: number): Promise<void> {
    try {
      const models = await this.host.listModels(provider);
      if (revision !== this.revision || this.disposed) return;
      this.state.agentModels = models;
      this.publish();
    } catch {
      // Catalog discovery must not delay history or replace conversation errors.
    }
  }

  private async loadModels(): Promise<void> {
    const version = ++this.modelVersion;
    const connectionVersion = this.connectionVersion;
    const provider = this.state.selectedProviderId;
    this.state.models = undefined;
    if (!provider) return;
    try {
      const models = await this.host.listModels(provider);
      if (
        version === this.modelVersion &&
        connectionVersion === this.connectionVersion &&
        provider === this.state.selectedProviderId &&
        !this.disposed
      )
        this.state.models = models;
    } catch {
      /* Manual model entry remains available when discovery is unavailable. */
    }
  }

  private async loadModelCatalog(providerId: string): Promise<void> {
    if (!this.state.providers.some((provider) => provider.id === providerId && provider.available))
      throw Object.assign(new Error("Provider unavailable."), {
        code: "AMBLE_HOST_INVALID_PROVIDER",
      });
    const connection = this.connectionVersion;
    const version = (this.catalogVersions.get(providerId) ?? 0) + 1;
    this.catalogVersions.set(providerId, version);
    const previous = this.state.catalogs?.[providerId]?.models ?? [];
    this.state.catalogs ??= {};
    this.state.catalogs[providerId] = {
      status: "loading",
      models: previous,
      stale: previous.length > 0,
    };
    this.publish();
    const current = () =>
      !this.disposed &&
      connection === this.connectionVersion &&
      this.catalogVersions.get(providerId) === version;
    try {
      const models = await this.host.listModels(providerId);
      if (current()) this.state.catalogs![providerId] = { status: "ready", models, stale: false };
    } catch {
      if (current())
        this.state.catalogs![providerId] = {
          status: "error",
          models: previous,
          stale: previous.length > 0,
        };
    }
  }

  private async startAgent(
    action: Extract<ViewAction, { type: "start" }>,
    begin: () => void,
  ): Promise<void> {
    this.requireTrusted();
    if (
      this.state.busy ||
      (!this.deps.listAllAgents && action.workspaceId !== this.state.selectedWorkspaceId) ||
      !this.state.workspaces.some((workspace) => workspace.id === action.workspaceId) ||
      (!this.deps.listAllAgents && action.providerId !== this.state.selectedProviderId)
    )
      return;
    if (
      !this.state.providers.some(
        (provider) => provider.id === action.providerId && provider.available,
      )
    )
      return;
    const revision = this.revision;
    begin();
    const model = action.model || (await this.deps.chooseModel(action.providerId));
    if (model === undefined || revision !== this.revision || this.disposed) return;
    this.requireTrusted();
    const agent = await this.host.createAgent({
      workspaceId: action.workspaceId,
      provider: action.providerId,
      model,
    });
    if (revision !== this.revision || this.disposed) return;
    this.agents.set(agent.id, agent);
    this.projectAgents();
    await this.selectAgent(agent.id);
  }

  private async sendMessage(
    action: Extract<ViewAction, { type: "send" }>,
    begin: () => void,
    acknowledged: () => void,
  ): Promise<void> {
    this.requireTrusted();
    this.requireWritableAgent(action.agentId);
    if (this.state.busy) return;
    begin();
    let ok = false;
    try {
      await this.host.send(action.agentId, action.text);
      ok = true;
    } finally {
      acknowledged();
      this.sendResult(action, ok);
    }
  }

  private sendResult(action: Extract<ViewAction, { type: "send" }>, ok: boolean): void {
    if (!this.disposed)
      this.deps.publish({
        type: "sendResult",
        requestId: action.requestId,
        agentId: action.agentId,
        ok,
      });
  }

  private async setAgentSetting(
    action: Extract<ViewAction, { type: "setAgentSetting" }>,
    begin: () => void,
  ): Promise<void> {
    this.requireTrusted();
    const agent = this.requireWritableAgent(action.agentId);
    if (this.state.busy || !this.host.updateAgentSetting) return;
    if (action.setting === "thinking" && !agent.thinkingUpdateSupported)
      throw Object.assign(new Error("Update the selected host."), {
        code: "DAEMON_UPDATE_REQUIRED",
      });
    if (
      (action.setting === "model" && !agent.modelUpdateSupported) ||
      (action.setting === "mode" && !agent.availableModes?.some((mode) => mode.id === action.value))
    )
      throw Object.assign(new Error("This runtime setting is unavailable."), {
        code: "AMBLE_HOST_INVALID_SETTING",
      });
    const revision = this.revision;
    begin();
    const updated = await this.host.updateAgentSetting(action.agentId, action);
    if (revision !== this.revision || this.disposed) return;
    this.agents.set(updated.id, updated);
    this.state.detail = updated.settingNotice;
    this.projectAgents();
  }

  private async respondToPermission(
    action: Extract<ViewAction, { type: "permission" }>,
  ): Promise<void> {
    this.requireTrusted();
    const agent = this.requireWritableAgent(action.agentId);
    const permission = agent.permissions.find((request) => request.id === action.requestId);
    if (!permission?.actions.some((option) => option.id === action.actionId))
      throw Object.assign(new Error("Permission request changed."), {
        code: "AMBLE_PERMISSION_DENIED",
      });
    const key = JSON.stringify([action.agentId, action.requestId]);
    if (this.permissionWrites.has(key)) return;
    this.permissionWrites.add(key);
    try {
      await this.host.respondToPermission(action.agentId, action.requestId, action.actionId);
    } finally {
      this.permissionWrites.delete(key);
    }
  }

  private async performArchive(action: Extract<ViewAction, { type: "archive" }>): Promise<void> {
    this.requireTrusted();
    const agent = this.requireWritableAgent(action.agentId);
    const revision = this.revision;
    if (
      !this.host.archiveAgent ||
      !this.deps.confirmArchive ||
      !(await this.deps.confirmArchive(agent.name))
    )
      return;
    this.requireTrusted();
    if (revision !== this.revision || this.disposed) return;
    this.requireWritableAgent(action.agentId);
    await this.host.archiveAgent(action.agentId);
    if (revision === this.revision && !this.disposed) await this.refresh();
    return;
  }

  private async performLoadOrchestration(): Promise<void> {
    const revision = this.connectionVersion;
    const version = ++this.orchestrationVersion;
    if (!this.host.getOrchestration)
      throw Object.assign(new Error("Orchestration is unavailable."), {
        code: "AMBLE_HOST_ORCHESTRATION_UNAVAILABLE",
      });
    this.state.orchestrationStatus = "loading";
    this.publish();
    try {
      const config = await this.host.getOrchestration();
      if (
        revision === this.connectionVersion &&
        version === this.orchestrationVersion &&
        !this.disposed
      ) {
        this.state.orchestration = config;
        this.state.orchestrationStatus = "ready";
      }
    } catch (error) {
      if (
        revision === this.connectionVersion &&
        version === this.orchestrationVersion &&
        !this.disposed
      )
        this.state.orchestrationStatus = "error";
      throw error;
    }
    return;
  }

  private async performSaveOrchestration(
    action: Extract<ViewAction, { type: "saveOrchestration" }>,
    begin: () => void,
  ): Promise<void> {
    this.requireTrusted();
    const revision = this.connectionVersion;
    if (
      !this.host.updateOrchestration ||
      this.state.busy ||
      this.state.orchestrationStatus !== "ready"
    )
      return;
    const version = ++this.orchestrationVersion;
    begin();
    this.state.orchestrationStatus = "saving";
    this.publish();
    try {
      const config = await this.host.updateOrchestration(action.patch);
      if (
        revision === this.connectionVersion &&
        version === this.orchestrationVersion &&
        !this.disposed
      ) {
        this.state.orchestration = config;
        this.state.orchestrationStatus = "ready";
      }
    } catch (error) {
      if (
        revision === this.connectionVersion &&
        version === this.orchestrationVersion &&
        !this.disposed
      )
        this.state.orchestrationStatus = "unknown";
      throw error;
    }
    return;
  }

  private async performLoadOlderHistory(
    action: Extract<ViewAction, { type: "loadOlderHistory" }>,
  ): Promise<void> {
    this.requireAgent(action.agentId);
    const revision = this.revision;
    const timeline = await this.host.loadOlderHistory();
    if (revision === this.revision && !this.disposed) this.applyTimeline(timeline);
    return;
  }

  private async perform(
    action: ViewAction,
    begin: () => void,
    acknowledged: () => void,
  ): Promise<void> {
    switch (action.type) {
      case "ready":
        this.publish();
        return;
      case "connect":
        await this.connect();
        return;
      case "refresh":
        await this.refresh();
        return;
      case "setAgentScope":
        if (!this.deps.listAllAgents) return;
        this.state.allAgents = action.scope === "all";
        await this.refresh();
        return;
      case "archive":
        await this.performArchive(action);
        return;
      case "loadOrchestration":
        await this.performLoadOrchestration();
        return;
      case "saveOrchestration":
        await this.performSaveOrchestration(action, begin);
        return;
      case "loadModelCatalog":
        await this.loadModelCatalog(action.providerId);
        return;
      case "selectWorkspace":
        await this.selectWorkspace(action.workspaceId);
        return;
      case "selectAgent":
        await this.selectAgent(action.agentId);
        return;
      case "selectProvider":
        if (
          this.state.providers.some(
            (provider) => provider.id === action.providerId && provider.available,
          )
        )
          this.state.selectedProviderId = action.providerId;
        await this.loadModels();
        this.publish();
        return;
      case "start":
        await this.startAgent(action, begin);
        return;
      case "send":
        await this.sendMessage(action, begin, acknowledged);
        return;
      case "stop":
        this.requireTrusted();
        this.requireWritableAgent(action.agentId);
        await this.host.stop(action.agentId);
        return;
      case "setAgentSetting":
        await this.setAgentSetting(action, begin);
        return;
      case "permission":
        await this.respondToPermission(action);
        return;
      case "loadOlderHistory":
        await this.performLoadOlderHistory(action);
        return;
    }
  }

  async handle(action: ViewAction): Promise<void> {
    if (this.disposed) return;
    if (action.type === "ready") {
      this.publish();
      return;
    }
    if (this.state.busy && (action.type === "send" || action.type === "start")) {
      if (action.type === "send") this.sendResult(action, false);
      return;
    }
    const actionVersion = ++this.actionVersion;
    let sendAcknowledged = false;
    let writeOperation: number | undefined;
    try {
      await this.perform(
        action,
        () => {
          writeOperation = ++this.busyOperation;
          this.state.busy = true;
          this.publish();
        },
        () => {
          sendAcknowledged = true;
        },
      );
    } catch (error) {
      if (actionVersion === this.actionVersion && !this.disposed)
        this.failure(operationCode(error));
    } finally {
      if (action.type === "send" && !sendAcknowledged) this.sendResult(action, false);
      if (writeOperation === this.busyOperation && !this.disposed) this.state.busy = false;
      this.publish();
    }
  }

  dispose(): Promise<void> {
    if (this.disposal) return this.disposal;
    this.disposed = true;
    ++this.connectionVersion;
    ++this.revision;
    try {
      this.unsubscribe();
    } catch {
      /* Authority retirement must survive listener failure. */
    }
    try {
      this.disposal = this.host.dispose();
    } catch (error) {
      this.disposal = Promise.reject(error);
    }
    return this.disposal;
  }
}
