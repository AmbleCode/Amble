export interface ConfigurationSnapshot {
  kind: "setup-import" | "plugin" | "mcp" | "skill";
  source: string;
  version: string;
  files: { path: string; content: string }[];
  inventoryComplete: boolean;
  missingCompanions?: number;
  previous?: { sourceDigest: string; version: string; binding: string };
}
export interface ConfigurationPreflightResult {
  version: 1;
  status: "complete" | "incomplete" | "unavailable";
  diagnostic: string | null;
  binding: string | null;
  sourceDigest: string | null;
  findings: { code: string; severity: "information" | "review" | "risk"; file: number | null }[];
  filesScanned: number;
  bytesScanned: number;
  staticOnly: true;
  executionAuthorized: false;
}
export interface ConfigurationPreflightPort {
  inspect(snapshot: ConfigurationSnapshot | null): Promise<ConfigurationPreflightResult>;
}
export function openConfigurationPreflight() {
  let state = {
    active: false,
    available: false,
    busy: false,
    result: null as ConfigurationPreflightResult | null,
    error: null as string | null,
  };
  let port: ConfigurationPreflightPort | null = null;
  let snapshot: ConfigurationSnapshot | null = null;
  let generation = 0;
  let selectionKey: string | undefined;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<typeof state>) => {
    state = { ...state, ...patch };
    listeners.forEach((fn) => fn());
  };
  return {
    getState: () => state,
    subscribe(fn: () => void) {
      listeners.add(fn);
      return () => {
        listeners.delete(fn);
      };
    },
    configure(next: {
      port: ConfigurationPreflightPort | null;
      snapshot: ConfigurationSnapshot | null;
      active: boolean;
      selectionKey?: string;
    }) {
      if (
        next.port === port &&
        JSON.stringify(next.snapshot) === JSON.stringify(snapshot) &&
        next.active === state.active &&
        selectionKey === next.selectionKey
      )
        return;
      generation++;
      port = next.port;
      snapshot = next.snapshot;
      selectionKey = next.selectionKey;
      publish({
        active: next.active,
        available: !!port && (!!snapshot || !!selectionKey),
        busy: false,
        result: null,
        error: null,
      });
    },
    async inspect() {
      if (!port || (!snapshot && !selectionKey) || !state.active || state.busy) return;
      const owned = ++generation;
      publish({ busy: true, error: null, result: null });
      try {
        const result = await port.inspect(snapshot);
        if (owned === generation && state.active) publish({ result });
      } catch (error) {
        if (owned === generation && state.active)
          publish({
            error:
              error instanceof Error &&
              /^CONFIGURATION_PREFLIGHT_(?:DENIED|REVIEW_CHANGED|INVALID)$/.test(error.message)
                ? error.message
                : "CONFIGURATION_PREFLIGHT_UNAVAILABLE",
          });
      } finally {
        if (owned === generation) publish({ busy: false });
      }
    },
  };
}
export type ConfigurationPreflightModel = ReturnType<typeof openConfigurationPreflight>;
