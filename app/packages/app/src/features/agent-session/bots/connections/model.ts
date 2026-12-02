import {
  SongConnectionsResultSchema,
  type SongConnectionAction,
  type SongConnectionCatalog,
  type SongConnectionSnapshot,
  type SongConnectionTarget,
  type SongConnectionsRequest,
  type SongConnectionsResult,
} from "@getpaseo/protocol/song-connections";

export interface BotsConnectionsTarget extends SongConnectionTarget {
  serverId: string;
}
export interface BotsConnectionsClient {
  request(serverId: string, request: SongConnectionsRequest): Promise<SongConnectionsResult>;
  isCurrent(): boolean;
}
export interface BotsConnectionsPanelState {
  busy: boolean;
  error: string | null;
  snapshot: SongConnectionSnapshot | null;
  serverName: string;
  catalog: SongConnectionCatalog | null;
  action: SongConnectionAction | null;
  history: SongConnectionSnapshot["actions"];
  pending: SongConnectionsRequest | null;
  recovery: Extract<SongConnectionsResult, { type: "binding-recovery" }> | null;
}
export const botsConnectionsError = (error: unknown) => {
  const code = error instanceof Error ? error.message : "";
  return /^SONG_CONNECTIONS_[A-Z_]{1,60}$/.test(code) ? code : "SONG_CONNECTIONS_UNAVAILABLE";
};

function connectionResultTarget(result: SongConnectionsResult): SongConnectionTarget | null {
  switch (result.type) {
    case "snapshot":
      return result.snapshot.target;
    case "action":
      return result.action.target;
    case "binding-recovery":
    case "unbound":
      return result.target;
    default:
      return null;
  }
}

function managedToolsAvailable(snapshot: SongConnectionSnapshot): boolean {
  return snapshot.global.enabled && snapshot.specialist.enabled && snapshot.nativeMcpSuppressed;
}
export function createBotsConnectionsModel(
  target: BotsConnectionsTarget,
  ports: BotsConnectionsClient,
) {
  const scope = { agentId: target.agentId, workspaceId: target.workspaceId, dotId: target.dotId };
  let active = false;
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let state: BotsConnectionsPanelState = {
    busy: false,
    error: null,
    snapshot: null,
    serverName: "",
    catalog: null,
    action: null,
    history: [],
    pending: null,
    recovery: null,
  };
  const listeners = new Set<() => void>();
  const current = (requestGeneration: number) =>
    active && ports.isCurrent() && requestGeneration === generation;
  const publish = (patch: Partial<BotsConnectionsPanelState>) => {
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  };
  const request = async (input: SongConnectionsRequest) => {
    const result = SongConnectionsResultSchema.parse(await ports.request(target.serverId, input));
    // Defense against a response adapter returning another pane's canonical identity.
    const resultTarget = connectionResultTarget(result);
    if (
      resultTarget &&
      (resultTarget.agentId !== scope.agentId ||
        resultTarget.workspaceId !== scope.workspaceId ||
        resultTarget.dotId !== scope.dotId)
    )
      throw new Error("SONG_CONNECTIONS_DENIED");
    if (
      "actionId" in input &&
      (result.type !== "action" ||
        result.action.id !== input.actionId ||
        ("expectedDigest" in input && result.action.digest !== input.expectedDigest))
    )
      throw new Error("SONG_CONNECTIONS_DENIED");
    if (
      result.type === "catalog" &&
      "serverName" in input &&
      result.catalog.serverName !== input.serverName
    )
      throw new Error("SONG_CONNECTIONS_DENIED");
    if ((input.action === "recover_binding") !== (result.type === "binding-recovery"))
      throw new Error("SONG_CONNECTIONS_DENIED");
    if (input.action === "cleanup_binding" && result.type !== "unbound")
      throw new Error("SONG_CONNECTIONS_DENIED");
    return result;
  };
  const apply = (result: SongConnectionsResult) => {
    if (result.type === "snapshot")
      publish({ snapshot: result.snapshot, history: result.snapshot.actions });
    if (result.type === "catalog") publish({ catalog: result.catalog });
    if (result.type === "action") publish({ action: result.action });
    if (result.type === "history") publish({ history: result.actions });
    if (result.type === "binding-recovery") publish({ recovery: result });
    if (result.type === "retired") publish({ action: null, history: [], pending: null });
    if (result.type === "unbound")
      publish({
        catalog: null,
        pending: null,
        recovery: { type: "binding-recovery", target: result.target, cleanup: null },
        snapshot: state.snapshot ? { ...state.snapshot, binding: null } : null,
      });
  };
  const schedule = () => {
    clearTimeout(timer);
    if (active && ports.isCurrent())
      timer = setTimeout(() => {
        void refresh();
      }, 3000);
  };
  async function refresh() {
    if (!active || state.busy || !ports.isCurrent()) return;
    const selectedServer = state.serverName;
    // An interrupted decision may not yet have an action response. Its exact ID survives inactivity.
    const selectedAction =
      state.pending && "actionId" in state.pending ? state.pending.actionId : state.action?.id;
    const token = ++generation;
    publish({ busy: true, error: null });
    try {
      const snapshot = await request({ action: "snapshot", target: scope });
      if (!current(token)) return;
      apply(snapshot);
      // Recover an interrupted claim before optional catalog reads that may be stale or denied.
      if (selectedAction) {
        const action = await request({
          action: "read_action",
          target: scope,
          actionId: selectedAction,
        });
        if (!current(token)) return;
        apply(action);
        if (
          action.type === "action" &&
          (!["pending", "ready"].includes(action.action.status) || action.action.code)
        )
          publish({ pending: null });
      }
      if (
        selectedServer &&
        snapshot.type === "snapshot" &&
        managedToolsAvailable(snapshot.snapshot)
      ) {
        const catalog = await request({
          action: "read_catalog",
          target: scope,
          serverName: selectedServer,
        });
        if (!current(token)) return;
        apply(catalog);
      }
    } catch (error) {
      if (current(token)) publish({ error: botsConnectionsError(error) });
    } finally {
      if (current(token)) {
        publish({ busy: false });
        schedule();
      }
    }
  }
  async function execute(input: SongConnectionsRequest): Promise<SongConnectionsResult | null> {
    if (!active || state.busy || !ports.isCurrent()) return null;
    if (
      input.target.agentId !== scope.agentId ||
      input.target.workspaceId !== scope.workspaceId ||
      input.target.dotId !== scope.dotId
    )
      return null;
    clearTimeout(timer);
    const token = ++generation;
    const execution =
      (input.action === "decide_action" && input.decision === "approve") ||
      input.action === "run_action";
    publish({ busy: true, error: null, ...(execution ? { pending: input } : {}) });
    try {
      const result = await request(input);
      if (!current(token)) return null;
      apply(result);
      if (result.type === "snapshot" && state.serverName) {
        if (managedToolsAvailable(result.snapshot)) {
          const catalog = await request({
            action: "read_catalog",
            target: scope,
            serverName: state.serverName,
          });
          if (!current(token)) return null;
          apply(catalog);
        } else publish({ catalog: null });
      }
      if (execution && result.type === "action") publish({ pending: null });
      return result;
    } catch (error) {
      if (current(token)) publish({ error: botsConnectionsError(error) });
      return null;
    } finally {
      if (current(token)) {
        publish({ busy: false });
        schedule();
      }
    }
  }
  return {
    getSnapshot: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setActive(value: boolean) {
      if (active === value) return;
      active = value;
      ++generation;
      clearTimeout(timer);
      if (!value) publish({ busy: false });
      else void refresh();
    },
    refresh,
    execute,
    async selectServer(serverName: string) {
      if (!active || !ports.isCurrent() || state.busy || state.pending) return;
      publish({ serverName, catalog: null });
      if (serverName) await execute({ action: "read_catalog", target: scope, serverName });
    },
    async selectAction(actionId: string) {
      if (!active || !ports.isCurrent() || state.busy || state.pending) return;
      publish({ action: null });
      await execute({ action: "read_action", target: scope, actionId });
    },
    async retryDecision() {
      if (!active || !ports.isCurrent() || state.busy) return;
      const pending = state.pending;
      if (!pending || !("actionId" in pending)) return;
      const recovered = await execute({
        action: "read_action",
        target: scope,
        actionId: pending.actionId,
      });
      if (recovered?.type !== "action") return;
      if (!["pending", "ready"].includes(recovered.action.status) || recovered.action.code) {
        publish({ pending: null });
        return;
      }
      // Existing explicit approval remains exact. Never substitute fresh arguments, identity or digest.
      await execute(pending);
    },
    async recoverHistory() {
      return execute({ action: "list_history", target: scope });
    },
    async recoverBinding() {
      return execute({ action: "recover_binding", target: scope });
    },
  };
}
export type BotsConnectionsModel = ReturnType<typeof createBotsConnectionsModel>;
