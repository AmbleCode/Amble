import type {
  LocalModelCatalogInput,
  LocalModelCatalogResult,
  LocalModelConnection,
  LocalModelDiagnostic,
  LocalModelEntry,
  LocalModelServer,
} from "@getpaseo/protocol/local-model-catalog";
import type { ModelServerDiscoveryOptions } from "@getpaseo/protocol/model-server-discovery";

export interface LocalModelsClient {
  localModels(input: LocalModelCatalogInput): Promise<LocalModelCatalogResult>;
  managedLocalModel?(
    input: import("@getpaseo/protocol/local-model-managed").ManagedLocalModelInput,
  ): Promise<import("@getpaseo/protocol/local-model-managed").ManagedLocalModelResult>;
  /**
   * Additive handoff: the same host client also offers bounded, opt-in model-server
   * discovery. Absent on older hosts and in local test clients.
   */
  discoverModelServers?(
    options?: ModelServerDiscoveryOptions,
  ): Promise<
    import("@getpaseo/protocol/model-server-discovery").ModelServerDiscoveryResponse["payload"]
  >;
  /**
   * Additive handoff: the same host client offers hardware-aware local-model fit. Absent on
   * older hosts and in local test clients.
   */
  recommendLocalModel?(input?: {
    refresh?: boolean;
  }): Promise<
    import("@getpaseo/protocol/local-model-recommendation").LocalModelRecommendationResult
  >;
}
export interface LocalModelsState {
  phase: "idle" | "loading" | "ready" | "error";
  operation?: LocalModelCatalogInput["operation"];
  mode: "saved" | "discover" | "manual";
  models: LocalModelEntry[];
  discovered: LocalModelEntry[];
  servers: LocalModelServer[];
  diagnostic?: LocalModelDiagnostic;
  readyModel?: LocalModelEntry;
  details?: LocalModelEntry;
  technical: boolean;
  advanced: boolean;
  address: string;
  apiKey: string;
  modelId: string;
  serverName: string;
  contextLength: string;
  timeoutSeconds: string;
  provider?: LocalModelConnection["provider"];
  query: string;
}
const unavailable: LocalModelCatalogResult = {
  models: [],
  servers: [],
  diagnostic: {
    code: "LOCAL_MODEL_HOST_UNAVAILABLE",
    message: "We couldn't reach the connected computer. Reconnect and try again.",
  },
};
export function createLocalModelsModel(client: LocalModelsClient) {
  let state: LocalModelsState = {
    phase: "idle",
    mode: "saved",
    models: [],
    discovered: [],
    servers: [],
    technical: false,
    advanced: false,
    address: "",
    apiKey: "",
    modelId: "",
    serverName: "",
    contextLength: "",
    timeoutSeconds: "",
    query: "",
  };
  const listeners = new Set<() => void>();
  let generation = 0;
  let closed = false;
  let started = false;
  let lastRefresh = 0;
  let discoveredConnection: LocalModelConnection | undefined;
  function publish(patch: Partial<LocalModelsState>) {
    if (closed) return;
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
  }
  // This dispatcher intentionally centralizes the catalog operation lifecycle and stale-result gate.
  // eslint-disable-next-line complexity
  async function run(input: LocalModelCatalogInput): Promise<LocalModelCatalogResult> {
    if (closed) return unavailable;
    const current = ++generation;
    publish({ phase: "loading", operation: input.operation, diagnostic: undefined });
    try {
      const result = await client.localModels(input);
      if (closed || current !== generation) return unavailable;
      const diagnostic =
        result.diagnostic ??
        (input.operation === "connect" ? result.servers[0]?.diagnostic : undefined);
      const patch: Partial<LocalModelsState> = {
        phase: diagnostic ? "error" : "ready",
        operation: undefined,
        diagnostic,
      };
      if (input.operation === "list" || input.operation === "remove") patch.models = result.models;
      if (input.operation === "discover" || input.operation === "connect") {
        patch.discovered = result.models;
        patch.servers = result.servers;
        discoveredConnection = input.connection;
      }
      if (input.operation === "add" && !diagnostic) {
        const added = result.models[0];
        if (added?.status === "ready" && added.providerId) {
          patch.models = [
            ...state.models.filter((item) => item.providerId !== added.providerId),
            added,
          ];
          patch.readyModel = added;
        }
      }
      if (input.operation === "test")
        patch.models = state.models.map(
          (item) => result.models.find((tested) => tested.providerId === item.providerId) ?? item,
        );
      publish(patch);
      return result;
    } catch {
      if (!closed && current === generation)
        publish({ phase: "error", operation: undefined, diagnostic: unavailable.diagnostic });
      return unavailable;
    }
  }
  async function list() {
    lastRefresh = Date.now();
    return run({ operation: "list" });
  }
  async function discover(connectionInput?: LocalModelConnection) {
    publish({ mode: connectionInput ? "manual" : "discover", readyModel: undefined, query: "" });
    if (!connectionInput) publish({ apiKey: "" });
    return run(
      connectionInput
        ? { operation: "connect", connection: connectionInput }
        : { operation: "discover" },
    );
  }
  function buildConnection(): LocalModelConnection | undefined {
    const contextLength = state.contextLength ? Number(state.contextLength) : undefined;
    const timeoutMs = state.timeoutSeconds ? Number(state.timeoutSeconds) * 1000 : undefined;
    if (
      !state.address.trim() ||
      (contextLength !== undefined &&
        (!Number.isInteger(contextLength) || contextLength < 1024 || contextLength > 2097152)) ||
      (timeoutMs !== undefined &&
        (!Number.isInteger(timeoutMs) || timeoutMs < 1000 || timeoutMs > 120000))
    ) {
      publish({
        phase: "error",
        diagnostic: {
          code: "LOCAL_MODEL_INVALID_SETTINGS",
          message:
            "Enter a server address. Advanced context must be 1,024–2,097,152 tokens and timeout 1–120 seconds.",
        },
      });
      return undefined;
    }
    return {
      address: state.address.trim(),
      ...(state.provider ? { provider: state.provider } : {}),
      ...(state.apiKey ? { apiKey: state.apiKey } : {}),
      ...(state.serverName ? { name: state.serverName } : {}),
      ...(contextLength ? { contextLength } : {}),
      ...(timeoutMs ? { timeoutMs } : {}),
    };
  }
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot() {
      return state;
    },
    async start() {
      if (started && !closed) return;
      closed = false;
      started = true;
      const result = await list();
      if (!closed && !result.diagnostic && result.models.length === 0) await discover();
    },
    list,
    discover,
    async refresh() {
      if (closed || state.phase === "loading" || Date.now() - lastRefresh < 30000) return;
      lastRefresh = Date.now();
      await (state.mode === "discover" ? discover() : list());
    },
    add: (modelId: string, connectionInput?: LocalModelConnection) =>
      run({ operation: "add", modelId, connection: connectionInput }),
    addEntry(entry: LocalModelEntry) {
      return run({
        operation: "add",
        modelId: entry.modelId,
        connection: discoveredConnection ?? { address: entry.baseUrl, provider: entry.provider },
      });
    },
    test: (providerId: string) => run({ operation: "test", providerId }),
    remove: (providerId: string) => run({ operation: "remove", providerId }),
    async select(entry: LocalModelEntry): Promise<LocalModelEntry | undefined> {
      const result = await list();
      if (closed || result.diagnostic) return;
      const found = result.models.find((item) => item.providerId === entry.providerId);
      if (found?.status === "ready") return found;
      publish({
        diagnostic: found?.diagnostic ?? {
          code: "LOCAL_MODEL_OFFLINE",
          message: "This model isn't available. Start its server, then reconnect.",
        },
      });
    },
    manual(entry?: LocalModelEntry) {
      generation++;
      publish({
        phase: "ready",
        mode: "manual",
        address: entry?.baseUrl ?? "",
        serverName: entry?.serverName ?? "",
        provider: entry?.provider,
        modelId: "",
        apiKey: "",
        advanced: false,
        discovered: [],
        servers: [],
        readyModel: undefined,
        diagnostic: undefined,
      });
      discoveredConnection = undefined;
    },
    setField(
      field:
        | "address"
        | "apiKey"
        | "modelId"
        | "serverName"
        | "contextLength"
        | "timeoutSeconds"
        | "query",
      value: string,
    ) {
      if (field === "address") {
        generation++;
        discoveredConnection = undefined;
      }
      publish({
        [field]: value,
        ...(field === "address"
          ? { apiKey: "", provider: undefined, discovered: [], servers: [] }
          : {}),
      });
    },
    setProvider(provider: LocalModelConnection["provider"]) {
      publish({ provider });
    },
    toggleAdvanced() {
      publish({ advanced: !state.advanced });
    },
    async connect() {
      const value = buildConnection();
      if (value) await discover(value);
    },
    async addManual() {
      const value = buildConnection();
      if (value && state.modelId.trim())
        await run({ operation: "add", modelId: state.modelId.trim(), connection: value });
    },
    showDetails(details?: LocalModelEntry) {
      publish({ details, technical: false });
    },
    toggleTechnical() {
      publish({ technical: !state.technical });
    },
    done() {
      publish({ readyModel: undefined, mode: "saved", diagnostic: undefined });
    },
    selectionFailed() {
      publish({
        phase: "error",
        diagnostic: {
          code: "LOCAL_MODEL_SELECTION_FAILED",
          message: "We couldn't select this model. Try again.",
        },
      });
    },
    close() {
      closed = true;
      generation++;
      listeners.clear();
    },
  };
}
export type LocalModelsModel = ReturnType<typeof createLocalModelsModel>;
