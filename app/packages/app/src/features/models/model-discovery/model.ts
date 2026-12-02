import type {
  LocalModelCatalogInput,
  LocalModelCatalogResult,
  LocalModelDiagnostic,
  LocalModelEntry,
} from "@getpaseo/protocol/local-model-catalog";
import type {
  ModelServerDiscoveryCandidate,
  ModelServerDiscoveryOptions,
  ModelServerDiscoveryResponse,
} from "@getpaseo/protocol/model-server-discovery";

export type ModelServerDiscoveryPayload = ModelServerDiscoveryResponse["payload"];

export interface ModelDiscoveryClient {
  discoverModelServers(options?: ModelServerDiscoveryOptions): Promise<ModelServerDiscoveryPayload>;
}

/** The existing local-models client: discovery only ever calls its connect/add path. */
export interface LocalModelsConnectClient {
  localModels(input: LocalModelCatalogInput): Promise<LocalModelCatalogResult>;
}

export interface ModelDiscoveryState {
  phase: "idle" | "scanning" | "ready" | "error";
  candidates: ModelServerDiscoveryCandidate[];
  diagnostics: LocalModelDiagnostic[];
  truncated: boolean;
  deadlineReached: boolean;
  scannedHosts: number;
  selected?: ModelServerDiscoveryCandidate;
  probe?: LocalModelCatalogResult;
  saved?: LocalModelEntry;
  diagnostic?: LocalModelDiagnostic;
}

const unavailable: LocalModelDiagnostic = {
  code: "MODEL_DISCOVERY_HOST_UNAVAILABLE",
  message: "We couldn't search this network. Reconnect and try again.",
};

export function discoveryAddressFor(candidate: ModelServerDiscoveryCandidate): string {
  return candidate.address || candidate.baseUrl;
}

export function createModelDiscoveryModel(dependencies: {
  discovery: ModelDiscoveryClient;
  localModels: LocalModelsConnectClient;
}) {
  let state: ModelDiscoveryState = {
    phase: "idle",
    candidates: [],
    diagnostics: [],
    truncated: false,
    deadlineReached: false,
    scannedHosts: 0,
  };
  const listeners = new Set<() => void>();
  let generation = 0;
  let closed = false;

  function publish(patch: Partial<ModelDiscoveryState>) {
    if (closed) return;
    state = { ...state, ...patch };
    for (const listener of listeners) listener();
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
    async scan(options?: ModelServerDiscoveryOptions) {
      if (closed) return;
      const current = ++generation;
      publish({
        phase: "scanning",
        diagnostics: [],
        diagnostic: undefined,
        selected: undefined,
        probe: undefined,
        saved: undefined,
      });
      try {
        const result = await dependencies.discovery.discoverModelServers(options);
        if (closed || current !== generation) return;
        publish({
          phase: "ready",
          candidates: result.candidates,
          diagnostics: result.diagnostics,
          truncated: result.truncated,
          deadlineReached: result.deadlineReached,
          scannedHosts: result.scannedHosts,
        });
      } catch {
        if (!closed && current === generation)
          publish({ phase: "error", candidates: [], diagnostic: unavailable });
      }
    },
    /** Hand a candidate to the existing local-models connect path. Never saves a provider. */
    async connect(candidate: ModelServerDiscoveryCandidate) {
      if (closed) return;
      const current = ++generation;
      publish({ phase: "scanning", selected: undefined, probe: undefined, saved: undefined });
      try {
        const probe = await dependencies.localModels.localModels({
          operation: "connect",
          connection: { address: discoveryAddressFor(candidate), provider: candidate.provider },
        });
        if (closed || current !== generation) return;
        publish({
          phase: probe.diagnostic ? "error" : "ready",
          selected: candidate,
          probe,
          diagnostic: probe.diagnostic,
        });
      } catch {
        if (!closed && current === generation) publish({ phase: "error", diagnostic: unavailable });
      }
    },
    /** The user's explicit save: the same `add` operation the local-models sheet uses. */
    async add(candidate: ModelServerDiscoveryCandidate, modelId: string) {
      const result = await dependencies.localModels.localModels({
        operation: "add",
        modelId,
        connection: { address: discoveryAddressFor(candidate), provider: candidate.provider },
      });
      if (!closed && result.models[0]) publish({ saved: result.models[0] });
      return result;
    },
    select(candidate?: ModelServerDiscoveryCandidate) {
      publish({ selected: candidate });
    },
    close() {
      closed = true;
      generation++;
      listeners.clear();
    },
  };
}

export type ModelDiscoveryModel = ReturnType<typeof createModelDiscoveryModel>;
