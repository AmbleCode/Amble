import { parseViewMessage, type ViewAction, type ViewState, type ViewUpdate } from "../view";

/** Extension-host API only. Credentials, raw transports and connection URLs never leave their owner. */
export interface SharedConnectionInfo {
  selected: boolean;
  label?: string;
  scopeKey?: string;
}
/** Labels are presentation only; route-like labels never cross into another extension. */
export function publicHostLabel(value: string | undefined): string {
  if (
    !value ||
    value.length > 120 ||
    [...value].some((c) => c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127) ||
    /:\/\/|[\\/]|[A-Za-z]:|(?:token|password|secret|key)\s*[=:]/i.test(value)
  )
    return "Selected Amble host";
  return value;
}
export interface AgentPanelSession {
  snapshot(): ViewState;
  handle(action: unknown): Promise<void>;
  subscribe(listener: (update: ViewUpdate) => void): () => void;
  dispose(): Promise<void>;
}
export interface AmbleExtensionApi {
  readonly version: 1;
  readonly capabilities: readonly string[];
  readonly connection: {
    current(): SharedConnectionInfo;
    choose(): Promise<void>;
    disconnect(): void;
    subscribe(listener: (info: SharedConnectionInfo) => void): () => void;
  };
  createAgentSession(): AgentPanelSession;
  registerAgentExplorer(open: () => Promise<void>): () => void;
  open(feature: "studio" | "remoteDesktop"): Promise<void>;
}
export interface PanelControllerPort {
  snapshot(): ViewState;
  handle(action: ViewAction): Promise<void>;
  dispose(): Promise<void>;
}
export interface ExtensionApiDependencies {
  trusted(): boolean;
  connection: AmbleExtensionApi["connection"];
  createController(publish: (update: ViewUpdate) => void): {
    controller: PanelControllerPort;
    detach(): void;
  };
  open(feature: "studio" | "remoteDesktop"): Promise<void>;
}

/** One saved-connection authority, independently owned presentations and subscriptions. */
export function createAmbleExtensionApi(deps: ExtensionApiDependencies) {
  let disposed = false;
  let disposal: Promise<void> | undefined;
  const sessions = new Set<AgentPanelSession>();
  const connectionSubscriptions = new Set<() => void>();
  let agentExplorer: (() => Promise<void>) | undefined;
  const requireAvailable = () => {
    if (disposed) throw new Error("AMBLE_EXTENSION_API_DISPOSED");
    if (!deps.trusted()) throw new Error("AMBLE_EXTENSION_API_UNTRUSTED");
  };
  const api: AmbleExtensionApi = {
    version: 1,
    capabilities: Object.freeze([
      "opaque-host-scope-v1",
      "independent-agent-sessions-v1",
      "agent-model-snapshot-v1",
      "agent-runtime-settings-v1",
      "provider-catalog-v1",
    ]),
    registerAgentExplorer(open) {
      requireAvailable();
      agentExplorer = open;
      return () => {
        if (agentExplorer === open) agentExplorer = undefined;
      };
    },
    connection: {
      current: () => (disposed ? { selected: false } : { ...deps.connection.current() }),
      async choose() {
        requireAvailable();
        await deps.connection.choose();
      },
      disconnect() {
        requireAvailable();
        deps.connection.disconnect();
      },
      subscribe(listener) {
        requireAvailable();
        const stop = deps.connection.subscribe((info) => {
          if (!disposed) listener({ ...info });
        });
        let active = true;
        const unsubscribe = () => {
          if (!active) return;
          active = false;
          try {
            stop();
          } catch {
            /* Continue owned cleanup. */
          }
          connectionSubscriptions.delete(unsubscribe);
        };
        connectionSubscriptions.add(unsubscribe);
        return unsubscribe;
      },
    },
    createAgentSession() {
      requireAvailable();
      const listeners = new Set<(update: ViewUpdate) => void>();
      let closed = false;
      let sessionDisposal: Promise<void> | undefined;
      const owned = deps.createController((update) => {
        if (closed || disposed) return;
        for (const listener of Array.from(listeners)) {
          try {
            listener(structuredClone(update));
          } catch {
            /* A presentation cannot break its peers. */
          }
        }
      });
      const session: AgentPanelSession = {
        snapshot: () => structuredClone(owned.controller.snapshot()),
        async handle(value) {
          requireAvailable();
          if (closed) throw new Error("AMBLE_AGENT_PANEL_DISPOSED");
          const action = parseViewMessage(value);
          if (!action) throw new Error("AMBLE_AGENT_PANEL_INVALID_ACTION");
          await owned.controller.handle(action);
        },
        subscribe(listener) {
          requireAvailable();
          if (closed) throw new Error("AMBLE_AGENT_PANEL_DISPOSED");
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
        dispose() {
          if (sessionDisposal) return sessionDisposal;
          closed = true;
          try {
            owned.detach();
          } catch {
            /* Still retire the controller. */
          }
          listeners.clear();
          sessions.delete(session);
          try {
            sessionDisposal = owned.controller.dispose();
          } catch (error) {
            sessionDisposal = Promise.reject(error);
          }
          return sessionDisposal;
        },
      };
      sessions.add(session);
      return Object.freeze(session);
    },
    async open(feature) {
      requireAvailable();
      if (feature !== "studio" && feature !== "remoteDesktop")
        throw new Error("AMBLE_EXTENSION_FEATURE_DENIED");
      await deps.open(feature);
    },
  };
  return {
    api: Object.freeze({ ...api, connection: Object.freeze(api.connection) }),
    async openAgentExplorer(): Promise<boolean> {
      if (disposed || !agentExplorer) return false;
      requireAvailable();
      await agentExplorer();
      return true;
    },
    dispose() {
      if (disposal) return disposal;
      disposed = true;
      agentExplorer = undefined;
      for (const stop of Array.from(connectionSubscriptions)) stop();
      disposal = Promise.allSettled(Array.from(sessions, (session) => session.dispose())).then(
        () => undefined,
      );
      return disposal;
    },
  };
}
