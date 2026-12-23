import { hideProductCodes } from "@getpaseo/protocol/visible-text";
import { createPaseoClient } from "@getpaseo/client";
import type {
  PaseoClient,
  PaseoClientConfig,
  PaseoAgent,
  PaseoAgentHandle,
  PaseoAgentProvider,
  PaseoAgentTimelineEvent,
  PaseoAgentTimelineRefetchOptions,
  OwnedSubscription,
  PaseoAgentListResult,
} from "@getpaseo/client";
import type {
  AgentDto,
  AgentSettingChange,
  CreateAgentInput,
  HostConnectionInput,
  HostEvent,
  HostService,
  HostState,
  TimelineDto,
  TimelineRowDto,
  OrchestrationDto,
} from "../contracts";
import { parseOrchestrationPatch } from "../orchestration";

type TimelinePage = Awaited<ReturnType<PaseoAgentHandle["timeline"]["refetch"]>>;
export interface HostServiceDependencies {
  /** Production composition may inject ws through the public SDK configuration. */
  createClient?: (config: PaseoClientConfig, input?: HostConnectionInput) => PaseoClient;
  observeAgentInventory?: boolean;
  isTrusted?(): boolean;
}

export class HostServiceError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "HostServiceError";
  }
}
const fail = (code: string, message: string): never => {
  throw new HostServiceError(code, message);
};
const noopLogger = { debug() {}, info() {}, warn() {}, error() {} };

function invalidConnectionAuthority(
  input: HostConnectionInput,
  hasInjectedClient: boolean,
): boolean {
  if (Object.hasOwn(input, "admitted"))
    return (
      Object.hasOwn(input, "local") ||
      input.password !== undefined ||
      input.url !== "ws://localhost/ws" ||
      !input.admitted?.serverId ||
      typeof input.admitted?.createTransport !== "function" ||
      !hasInjectedClient
    );
  if (Object.hasOwn(input, "local"))
    return (
      typeof input.local?.home !== "string" ||
      !input.local.home.trim() ||
      typeof input.local.listen !== "string" ||
      !input.local.listen.trim() ||
      typeof input.local.socketPath !== "string" ||
      !input.local.socketPath.trim() ||
      input.url !== "ws://localhost/ws" ||
      input.password !== undefined ||
      !hasInjectedClient
    );
  return !input.password;
}

function validateConnection(input: HostConnectionInput, hasInjectedClient: boolean): URL {
  let url: URL;
  try {
    url = new URL(input.url);
  } catch {
    fail("AMBLE_HOST_INVALID_CONNECTION", "Enter a WebSocket host URL ending in /ws.");
  }
  if (
    !["ws:", "wss:"].includes(url!.protocol) ||
    url!.pathname !== "/ws" ||
    url!.username ||
    url!.password ||
    url!.search ||
    url!.hash ||
    invalidConnectionAuthority(input, hasInjectedClient)
  ) {
    fail(
      "AMBLE_HOST_INVALID_CONNECTION",
      "Use an authenticated WebSocket /ws URL or an admitted local host connection.",
    );
  }
  return url!;
}

function hasControlCharacter(value: string): boolean {
  return Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return code < 32 || code === 127;
  });
}

/** No raw transport errors, snapshots, permission inputs, tool payloads or credentials cross this boundary. */
export function createHostService(deps: HostServiceDependencies = {}): HostService {
  const factory = deps.createClient ?? createPaseoClient;
  const listeners = new Set<(event: HostEvent) => void>();
  let state: HostState = { status: "disconnected" };
  let client: PaseoClient | null = null;
  let generation = 0;
  let selection = 0;
  let remembered: HostConnectionInput | null = null;
  let active: {
    handle: PaseoAgentHandle;
    timeline: TimelineDto;
    cursor: TimelinePage["startCursor"];
    loading: boolean;
  } | null = null;
  let selectionCleanups: Array<() => void> = [];
  let refreshInFlight = false;
  let refreshAgain = false;
  let refreshVersion = 0;
  let historyVersion = 0;
  let connectionTimer: ReturnType<typeof setInterval> | null = null;
  let inventorySubscription: OwnedSubscription<PaseoAgentListResult> | undefined;
  let inventoryListener: (() => void) | undefined;
  let inventoryRequest = 0;

  function clearInventory() {
    inventoryRequest++;
    inventoryListener?.();
    inventoryListener = undefined;
    const subscription = inventorySubscription;
    inventorySubscription = undefined;
    void subscription?.release().catch(() => {});
  }
  function requireWriteTrust() {
    if (deps.isTrusted?.() === false)
      fail("AMBLE_HOST_UNTRUSTED", "Trust the workspace before changing this host.");
  }
  function orchestrationDto(
    value: Awaited<ReturnType<PaseoClient["config"]["get"]>>["config"]["orchestration"],
  ): OrchestrationDto {
    const projected = {
      enabled: value?.enabled ?? false,
      ...(value?.maxWorkers === undefined ? {} : { maxWorkers: value.maxWorkers }),
      orchestrator: value?.orchestrator
        ? { provider: value.orchestrator.provider, model: value.orchestrator.model }
        : null,
      subAgents: (value?.subAgents ?? []).map((model) => ({
        provider: model.provider,
        model: model.model,
      })),
    };
    if (!parseOrchestrationPatch(projected))
      fail(
        "AMBLE_HOST_ORCHESTRATION_INVALID",
        "This host's orchestration settings could not be read safely.",
      );
    return projected;
  }

  function emit(event: HostEvent) {
    for (const listener of listeners) {
      try {
        listener(structuredClone(event));
      } catch {
        /* An observer cannot break owned cleanup. */
      }
    }
  }
  function setState(status: HostState["status"]) {
    state = { status };
    emit({ type: "state", state });
  }
  function alive() {
    if (state.status === "disposed")
      fail("AMBLE_HOST_DISPOSED", "The connection service is closed.");
  }
  function context() {
    alive();
    inspectConnection();
    if (
      !client ||
      state.status !== "connected" ||
      client.getConnectionState().status !== "connected"
    ) {
      fail("AMBLE_HOST_DISCONNECTED", "Connect to an authenticated Amble host first.");
    }
    return { client: client!, generation };
  }
  function check(c: { client: PaseoClient; generation: number }) {
    inspectConnection();
    if (c.client !== client || c.generation !== generation || state.status === "disposed") {
      fail("AMBLE_HOST_STALE", "The connection changed. Refresh the selected work.");
    }
  }
  async function run<T>(operation: (c: PaseoClient) => Promise<T>): Promise<T> {
    const c = context();
    try {
      const result = await operation(c.client);
      check(c);
      return result;
    } catch (error) {
      check(c);
      if (error instanceof HostServiceError) throw error;
      return fail(
        "AMBLE_HOST_REQUEST_FAILED",
        "The host could not complete this request. Check connection and access.",
      );
    }
  }
  function safe(value: string): string {
    let text = value;
    if (remembered?.password) text = text.split(remembered.password).join("[redacted]");
    return text;
  }
  function id(value: string) {
    if (!value || value.length > 2048 || hasControlCharacter(value))
      fail("AMBLE_HOST_INVALID_ID", "The host returned an invalid identifier.");
    return value;
  }
  function agentDto(agent: PaseoAgent): AgentDto {
    return {
      id: id(agent.id),
      workspaceId: agent.workspaceId ? id(agent.workspaceId) : null,
      name: safe(agent.title ?? "Agent"),
      provider: id(agent.provider),
      model:
        agent.runtimeInfo?.model || agent.model
          ? safe(agent.runtimeInfo?.model || agent.model!)
          : null,
      // The existing host operation accepts explicit IDs; snapshots advertise no
      // provider model-switch capability. This does not predict provider acceptance.
      modelUpdateSupported: true,
      currentModeId: agent.currentModeId ? id(agent.currentModeId) : null,
      availableModes: agent.capabilities.supportsDynamicModes
        ? agent.availableModes.map((mode) => ({ id: id(mode.id), label: safe(mode.label) }))
        : [],
      thinkingOptionId:
        agent.effectiveThinkingOptionId || agent.thinkingOptionId
          ? id(agent.effectiveThinkingOptionId || agent.thinkingOptionId!)
          : null,
      thinkingUpdateSupported: client?.agents.ref(agent.id).thinkingUpdateSupported === true,
      status: agent.status,
      permissions: agent.pendingPermissions.map((p) => ({
        id: id(p.id),
        name: safe(p.name),
        kind: p.kind,
        ...(p.title ? { title: safe(p.title) } : {}),
        actions: (p.actions ?? []).map((a) => ({
          id: id(a.id),
          label: safe(a.label),
          behavior: a.behavior,
        })),
      })),
      ...(agent.archivedAt ? { archivedAt: safe(agent.archivedAt) } : {}),
    };
  }
  function validateAgentSetting(
    agent: PaseoAgent,
    handle: PaseoAgentHandle,
    change: AgentSettingChange,
  ) {
    const value = change.value;
    if (value !== null && (!value.trim() || value.length > 256 || hasControlCharacter(value)))
      fail("AMBLE_HOST_INVALID_SETTING", "Select a valid runtime setting.");
    if (change.setting === "thinking" && !handle.thinkingUpdateSupported)
      fail("DAEMON_UPDATE_REQUIRED", "Update the host to change agent thinking.");
    if (
      change.setting === "mode" &&
      (!agent.capabilities.supportsDynamicModes ||
        !agent.availableModes.some((mode) => mode.id === value))
    )
      fail("AMBLE_HOST_INVALID_SETTING", "Select a mode advertised by this agent.");
  }
  interface SettingLifetime {
    client: PaseoClient;
    generation: number;
  }
  type SettingNotice = Awaited<ReturnType<PaseoAgentHandle["setMode"]>>;
  async function loadSettingSnapshot(
    lifetime: SettingLifetime,
    selected: number,
    agentId: string,
  ): Promise<PaseoAgent> {
    const refreshed = await validSelection(lifetime, selected).handle.refresh();
    validSelection(lifetime, selected);
    const snapshot = refreshed?.agent;
    if (snapshot && snapshot.id !== agentId)
      fail("AMBLE_HOST_STALE", "The selected conversation changed.");
    if (!snapshot || snapshot.archivedAt)
      fail(
        "AMBLE_HOST_AGENT_READ_ONLY",
        "Select an active conversation before changing its settings.",
      );
    return snapshot!;
  }
  async function validateThinkingSetting(
    c: PaseoClient,
    lifetime: SettingLifetime,
    selected: number,
    agent: PaseoAgent,
    value: string,
  ) {
    const catalog = await c.providers.listModels(agent.provider as PaseoAgentProvider);
    validSelection(lifetime, selected);
    const model = agent.runtimeInfo?.model || agent.model;
    const advertised = catalog.models?.some(
      (entry) => entry.id === model && entry.thinkingOptions?.some((option) => option.id === value),
    );
    if (catalog.error || !advertised)
      fail("AMBLE_HOST_INVALID_SETTING", "Select a thinking option advertised for this model.");
  }
  async function applyAgentSetting(
    handle: PaseoAgentHandle,
    change: AgentSettingChange,
    value: string | null,
  ): Promise<SettingNotice> {
    switch (change.setting) {
      case "model":
        await handle.setModel(value);
        return null;
      case "mode":
        return handle.setMode(change.value);
      case "thinking":
        return handle.setThinkingOption(value);
      default:
        return fail("AMBLE_HOST_INVALID_SETTING", "Select a supported runtime setting.");
    }
  }
  function projectAgentSetting(agent: PaseoAgent, notice: SettingNotice) {
    const updated = agentDto(agent);
    if (notice)
      updated.settingNotice = "The provider returned a runtime notice. Review the agent in Studio.";
    emit({ type: "agent", agent: updated });
    return updated;
  }
  function row(entry: TimelinePage["entries"][number]): TimelineRowDto {
    const item = entry.item;
    let text: string;
    switch (item.type) {
      case "user_message":
      case "assistant_message":
      case "reasoning":
        text = item.text;
        break;
      case "tool_call":
        text = `${item.name}: ${item.status}`;
        break;
      case "todo":
        text = item.items.map((t) => `${t.completed ? "[x]" : "[ ]"} ${t.text}`).join("\n");
        break;
      case "error":
        text = "The agent reported an error. Review it in Amble.";
        break;
      case "notification":
        text = hideProductCodes(item.message);
        break;
      case "compaction":
        text = `Context compaction: ${item.status}`;
        break;
      case "plugin":
        text = "Extension activity";
        break;
      case "provider_switch":
        text = `Switched from ${item.fromProvider} to ${item.toProvider}`;
        break;
    }
    return { seq: entry.seqStart, kind: item.type, text: safe(text) };
  }
  function clearSelection() {
    selection++;
    historyVersion++;
    refreshVersion++;
    refreshInFlight = refreshAgain = false;
    active = null;
    for (const cleanup of selectionCleanups.splice(0)) {
      try {
        cleanup();
      } catch {
        /* Client close releases remote ownership. */
      }
    }
  }
  async function close(c: PaseoClient | null) {
    if (c) {
      try {
        await c.close();
      } catch {
        /* Fixed safe lifecycle state; never surface raw transport errors. */
      }
    }
  }
  function stopWatchingConnection() {
    if (connectionTimer) clearInterval(connectionTimer);
    connectionTimer = null;
  }
  function inspectConnection() {
    if (
      state.status !== "connected" ||
      !client ||
      client.getConnectionState().status === "connected"
    )
      return;
    const old = client;
    client = null;
    generation++;
    clearInventory();
    clearSelection();
    stopWatchingConnection();
    setState("disconnected");
    void close(old);
  }
  function validSelection(c: { client: PaseoClient; generation: number }, s: number) {
    check(c);
    if (s !== selection || !active) fail("AMBLE_HOST_STALE", "The selected conversation changed.");
    return active!;
  }
  function applyPage(page: TimelinePage, older: boolean) {
    if (page.error)
      fail("AMBLE_HOST_HISTORY_FAILED", "History is unavailable. Check host access and retry.");
    const target = active!;
    const merge = target.timeline.epoch === page.epoch && !page.reset && !page.staleCursor;
    const firstSeq = page.entries[0]?.seqStart ?? page.window.minSeq;
    const retained = merge ? target.timeline.rows.filter((r) => older || r.seq < firstSeq) : [];
    const rows = new Map<number, TimelineRowDto>(retained.map((r) => [r.seq, r]));
    for (const entry of page.entries) rows.set(entry.seqStart, row(entry));
    target.timeline = {
      agentId: target.handle.id,
      epoch: id(page.epoch),
      rows: [...rows.values()].sort((a, b) => a.seq - b.seq),
      hasOlder: merge && !older && retained.length ? target.timeline.hasOlder : page.hasOlder,
    };
    if (!merge || older || !retained.length) target.cursor = page.startCursor;
    if (page.agent) emit({ type: "agent", agent: agentDto(page.agent) });
    emit({ type: "timeline", timeline: target.timeline });
    return structuredClone(target.timeline);
  }
  async function fetchHistory(
    c: { client: PaseoClient; generation: number },
    s: number,
    options?: PaseoAgentTimelineRefetchOptions,
  ) {
    const target = validSelection(c, s);
    const version = ++historyVersion;
    const page = await target.handle.timeline.refetch({
      limit: 100,
      projection: "projected",
      ...options,
    });
    validSelection(c, s);
    if (version !== historyVersion)
      fail("AMBLE_HOST_STALE", "History changed. Refresh the conversation.");
    if (page.agentId !== target.handle.id)
      fail("AMBLE_HOST_HISTORY_FAILED", "The host returned a different conversation.");
    return applyPage(page, options?.direction === "before");
  }
  async function fetchInitialHistory(
    c: { client: PaseoClient; generation: number },
    s: number,
  ): Promise<TimelineDto> {
    for (;;) {
      try {
        return await fetchHistory(c, s);
      } catch (error) {
        // An epoch replacement during initial load discards the old page and refetches.
        validSelection(c, s);
        if (!(error instanceof HostServiceError) || error.code !== "AMBLE_HOST_STALE") throw error;
      }
    }
  }
  function scheduleRefresh(c: { client: PaseoClient; generation: number }, s: number) {
    if (s !== selection || c.generation !== generation || c.client !== client || !active) return;
    if (active.loading) {
      refreshAgain = true;
      return;
    }
    if (refreshInFlight) {
      refreshAgain = true;
      return;
    }
    refreshInFlight = true;
    const version = ++refreshVersion;
    void fetchHistory(c, s)
      .catch((error: unknown) => {
        // A newer history request deliberately fences this reply; it is not a failure.
        if (error instanceof HostServiceError && error.code === "AMBLE_HOST_STALE") return;
        if (s === selection && c.generation === generation && active)
          emit({
            type: "error",
            code: "AMBLE_HOST_HISTORY_FAILED",
            message: "History could not refresh. Check access and reconnect.",
          });
      })
      .finally(() => {
        if (version !== refreshVersion) return;
        refreshInFlight = false;
        if (refreshAgain) {
          refreshAgain = false;
          scheduleRefresh(c, s);
        }
      });
  }
  function onTimeline(
    event: PaseoAgentTimelineEvent,
    c: { client: PaseoClient; generation: number },
    s: number,
  ) {
    if (
      s !== selection ||
      c.generation !== generation ||
      c.client !== client ||
      !active ||
      event.agentId !== active.handle.id
    )
      return;
    if (event.event.type === "error") {
      clearSelection();
      emit({
        type: "error",
        code: "AMBLE_HOST_TIMELINE_DENIED",
        message: "Live history ended. Check host access and select the conversation again.",
      });
      return;
    }
    if (event.event.type === "replacement") {
      historyVersion++;
      active.timeline = {
        agentId: active.handle.id,
        epoch: id(event.event.epoch),
        rows: [],
        hasOlder: false,
      };
      active.cursor = null;
      emit({ type: "timeline", timeline: active.timeline });
    }
    scheduleRefresh(c, s);
  }
  async function connect(input: HostConnectionInput) {
    alive();
    const url = validateConnection(input, !!deps.createClient);
    const old = client;
    client = null;
    const g = ++generation;
    clearInventory();
    stopWatchingConnection();
    clearSelection();
    remembered = {
      ...input,
      ...(input.local ? { local: { ...input.local } } : {}),
      url: url!.href,
    };
    setState("connecting");
    await close(old);
    if (g !== generation || state.status === "disposed")
      fail("AMBLE_HOST_STALE", "The connection changed.");
    let candidate: PaseoClient | null = null;
    try {
      candidate = factory(
        {
          url: url!.href,
          ...(input.password ? { password: input.password } : {}),
          logger: noopLogger,
          reconnect: { enabled: false },
        },
        { ...remembered },
      );
      client = candidate;
      await candidate.connect();
      check({ client: candidate, generation: g });
      if (deps.observeAgentInventory) {
        const owner = candidate;
        inventoryListener = owner.agents.subscribe((update) => {
          if (owner !== client || generation !== g) return;
          if (update.kind === "upsert") emit({ type: "agent", agent: agentDto(update.agent) });
          else emit({ type: "agentRemoved", agentId: id(update.agentId) });
        });
      }
      setState("connected");
      connectionTimer = setInterval(inspectConnection, 1000);
      connectionTimer.unref?.();
    } catch (error) {
      await close(candidate);
      if (g !== generation) fail("AMBLE_HOST_STALE", "The connection changed.");
      client = null;
      setState("disconnected");
      if (error instanceof HostServiceError) throw error;
      fail(
        "AMBLE_HOST_CONNECT_FAILED",
        "Could not authenticate with the host. Check the address, password and access.",
      );
    }
  }
  const service: HostService = {
    getState: () => {
      inspectConnection();
      return { ...state };
    },
    subscribe(listener) {
      alive();
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    connect,
    async reconnect() {
      alive();
      if (!remembered) fail("AMBLE_HOST_INVALID_CONNECTION", "Choose a host before reconnecting.");
      await connect({ ...remembered! });
    },
    async disconnect() {
      alive();
      const old = client;
      client = null;
      generation++;
      clearInventory();
      clearSelection();
      stopWatchingConnection();
      setState("disconnected");
      await close(old);
    },
    async dispose() {
      if (state.status === "disposed") return;
      const old = client;
      client = null;
      generation++;
      clearInventory();
      clearSelection();
      stopWatchingConnection();
      remembered = null;
      setState("disposed");
      listeners.clear();
      await close(old);
    },
    listProjects: () =>
      run(async (c) => {
        const result = await c.projects.list();
        return result.projects.map((p) => ({
          id: id(p.projectId),
          name: safe(p.projectDisplayName),
        }));
      }),
    listWorkspaces: (projectId) =>
      run(async (c) => {
        const result = [];
        const seen = new Set<string>();
        let cursor: string | undefined;
        do {
          const page = await c.workspaces.list({
            filter: projectId ? { projectId } : undefined,
            page: { limit: 200, cursor },
          });
          if (c !== client) fail("AMBLE_HOST_STALE", "The connection changed.");
          for (const w of page.entries)
            // A managed workspace belongs to no project, so there is nothing to list it under.
            if (w.projectId !== null && (!projectId || w.projectId === projectId))
              result.push({
                id: id(w.id),
                projectId: id(w.projectId),
                name: safe(w.name),
                status: w.status,
              });
          cursor = page.pageInfo.nextCursor ?? undefined;
          if (cursor && seen.has(cursor))
            fail("AMBLE_HOST_REQUEST_FAILED", "The host returned an invalid page.");
          if (cursor) seen.add(cursor);
        } while (cursor);
        return result;
      }),
    listProviders: () =>
      run(async (c) => {
        const result = await c.providers.listAvailable();
        if (result.error)
          fail("AMBLE_HOST_REQUEST_FAILED", "Provider availability is unavailable.");
        return result.providers.map((p) => ({ id: id(p.provider), available: p.available }));
      }),
    listModels: (providerId) =>
      run(async (c) => {
        const providers = await c.providers.listAvailable();
        if (
          providers.error ||
          !providers.providers.some((p) => p.provider === providerId && p.available)
        )
          fail("AMBLE_HOST_INVALID_PROVIDER", "Select an available host provider.");
        if (c !== client) fail("AMBLE_HOST_STALE", "The connection changed.");
        const result = await c.providers.listModels(providerId as PaseoAgentProvider);
        if (result.error)
          fail("AMBLE_HOST_REQUEST_FAILED", "The host model catalog is unavailable.");
        return (result.models ?? [])
          .filter((m) => m.isSelectable !== false)
          .map((m) => {
            const thinkingOptions = m.thinkingOptions?.map((option) => ({
              id: id(option.id),
              label: safe(option.label),
            }));
            return thinkingOptions
              ? { id: id(m.id), label: safe(m.label), thinkingOptions }
              : { id: id(m.id), label: safe(m.label) };
          });
      }),
    listAgents: (workspaceId) =>
      run(async (c) => {
        const request = ++inventoryRequest;
        const result: AgentDto[] = [];
        const seen = new Set<string>();
        let cursor: string | undefined;
        do {
          const options = {
            page: { limit: 200, cursor },
            ...(deps.observeAgentInventory ? { filter: { includeArchived: true } } : {}),
          };
          let page: PaseoAgentListResult;
          if (deps.observeAgentInventory && cursor === undefined) {
            const observed = await c.agents.list({ ...options, subscribe: {} });
            if (c !== client || request !== inventoryRequest) {
              await observed.subscription.release();
              fail("AMBLE_HOST_STALE", "The agent inventory changed. Refresh it.");
            }
            const previous = inventorySubscription;
            inventorySubscription = observed.subscription;
            await previous?.release();
            page = observed;
          } else page = await c.agents.list(options);
          if (c !== client) fail("AMBLE_HOST_STALE", "The connection changed.");
          for (const entry of page.entries)
            if (!workspaceId || entry.agent.workspaceId === workspaceId)
              result.push(agentDto(entry.agent));
          cursor = page.pageInfo.nextCursor ?? undefined;
          if (cursor && seen.has(cursor))
            fail("AMBLE_HOST_REQUEST_FAILED", "The host returned an invalid page.");
          if (cursor) seen.add(cursor);
        } while (cursor);
        return result;
      }),
    updateAgentSetting: (agentId, change) =>
      run(async (c) => {
        requireWriteTrust();
        const lifetime = context();
        const selected = selection;
        const target = validSelection(lifetime, selected);
        if (target.handle.id !== agentId || target.loading)
          fail("AMBLE_HOST_STALE", "Select the conversation before changing its settings.");
        const snapshot = await loadSettingSnapshot(lifetime, selected, agentId);
        const value = change.value;
        validateAgentSetting(snapshot, target.handle, change);
        if (change.setting === "thinking" && value !== null)
          await validateThinkingSetting(c, lifetime, selected, snapshot, value);
        requireWriteTrust();
        if (c !== client) fail("AMBLE_HOST_STALE", "The connection changed.");
        const notice = await applyAgentSetting(target.handle, change, value);
        validSelection(lifetime, selected);
        if (notice?.type === "error")
          fail(
            "AMBLE_HOST_SETTING_REJECTED",
            "The provider rejected this setting. Review the agent in Studio.",
          );
        const result = await target.handle.refresh();
        validSelection(lifetime, selected);
        if (!result?.agent)
          fail("AMBLE_HOST_REQUEST_FAILED", "Refresh to confirm the runtime setting.");
        if (result!.agent.id !== agentId)
          fail("AMBLE_HOST_STALE", "The selected conversation changed.");
        return projectAgentSetting(result!.agent, notice);
      }),
    createAgent: (input: CreateAgentInput) =>
      run(async (c) => {
        if (!input.model.trim() || input.provider.includes("/"))
          fail("AMBLE_HOST_MODEL_REQUIRED", "Select a host model before starting an agent.");
        const handle = await c.workspaces.ref(input.workspaceId).agents.create({
          config: { provider: `${input.provider}/${input.model}` },
          ...(input.title !== undefined ? { title: input.title } : {}),
          ...(input.prompt !== undefined ? { prompt: input.prompt } : {}),
        });
        const snapshot = handle.current();
        if (!snapshot)
          fail("AMBLE_HOST_REQUEST_FAILED", "The host did not return the created agent.");
        return agentDto(snapshot!);
      }),
    async selectAgent(agentId) {
      const c = context();
      clearSelection();
      if (agentId === null) return null;
      const s = selection;
      const handle = c.client.agents.ref(agentId);
      active = {
        handle,
        timeline: { agentId, epoch: "", rows: [], hasOlder: false },
        cursor: null,
        loading: true,
      };
      emit({ type: "timeline", timeline: active.timeline });
      try {
        const unsubscribe = handle.timeline.subscribe((event) => onTimeline(event, c, s));
        selectionCleanups.push(() => {
          void Promise.resolve(unsubscribe()).catch(() => {});
        });
        selectionCleanups.push(
          handle.subscribe((update) => {
            if (s !== selection || c.generation !== generation || c.client !== client) return;
            if (update.kind === "upsert") emit({ type: "agent", agent: agentDto(update.agent) });
            else {
              clearSelection();
              emit({
                type: "error",
                code: "AMBLE_HOST_AGENT_REMOVED",
                message: "This conversation is no longer available.",
              });
            }
          }),
        );
        await unsubscribe.ready;
        const timeline = await fetchInitialHistory(c, s);
        validSelection(c, s).loading = false;
        if (refreshAgain) {
          refreshAgain = false;
          scheduleRefresh(c, s);
        }
        return timeline;
      } catch (error) {
        check(c);
        if (s !== selection) fail("AMBLE_HOST_STALE", "The selected conversation changed.");
        clearSelection();
        if (error instanceof HostServiceError) throw error;
        return fail(
          "AMBLE_HOST_HISTORY_FAILED",
          "History is unavailable. Check host access and retry.",
        );
      }
    },
    loadOlderHistory: () =>
      run(async () => {
        const c = context();
        const s = selection;
        const target = validSelection(c, s);
        if (!target.timeline.hasOlder || !target.cursor) return structuredClone(target.timeline);
        return fetchHistory(c, s, { direction: "before", cursor: target.cursor });
      }),
    send: (agentId, text) =>
      run(async (c) => {
        if (!text.trim() || text.length > 32000 || text.includes("\0"))
          fail("AMBLE_HOST_INVALID_MESSAGE", "Enter a message of up to 32,000 characters.");
        await c.agents.ref(agentId).send(text);
      }),
    stop: (agentId) => run((c) => c.agents.ref(agentId).stop()),
    archiveAgent: (agentId) =>
      run(async (c) => {
        requireWriteTrust();
        await c.agents.ref(agentId).archive();
      }),
    getOrchestration: () =>
      run(async (c) => orchestrationDto((await c.config.get()).config.orchestration)),
    updateOrchestration: (patch) =>
      run(async (c) => {
        const parsed = parseOrchestrationPatch(patch);
        if (!parsed)
          fail(
            "AMBLE_HOST_ORCHESTRATION_INVALID",
            "Use supported model choices and a worker limit from 1 to 10.",
          );
        requireWriteTrust();
        // The public SDK does not expose server_info.multitaskDispatch. Do not infer it.
        if (Object.hasOwn(parsed!, "maxWorkers"))
          fail(
            "AMBLE_HOST_CAPABILITY_UNAVAILABLE",
            "Manage the worker limit in Studio until this connection reports support.",
          );
        const accepted = parsed!;
        const orchestration: NonNullable<Parameters<typeof c.config.patch>[0]["orchestration"]> =
          {};
        if (accepted.enabled !== undefined) orchestration.enabled = accepted.enabled;
        if (Object.hasOwn(accepted, "orchestrator"))
          orchestration.orchestrator = accepted.orchestrator ? { ...accepted.orchestrator } : null;
        if (accepted.subAgents !== undefined)
          orchestration.subAgents = accepted.subAgents.map((model) => ({
            provider: model.provider,
            model: model.model,
          }));
        const response = await c.config.patch({ orchestration });
        return orchestrationDto(response.config.orchestration);
      }),
    respondToPermission: (agentId, requestId, actionId) =>
      run(async (c) => {
        const handle = c.agents.ref(agentId);
        const refreshed = await handle.refresh();
        if (c !== client) fail("AMBLE_HOST_STALE", "The connection changed.");
        const request = refreshed?.agent.pendingPermissions.find((p) => p.id === requestId);
        const action = request?.actions?.find((a) => a.id === actionId);
        if (!action)
          fail(
            "AMBLE_HOST_INVALID_PERMISSION_ACTION",
            "This permission option is no longer available. Refresh the conversation.",
          );
        await handle.respondToPermission({
          requestId,
          response: { behavior: action!.behavior, selectedActionId: action!.id },
        });
      }),
  };
  return service;
}
