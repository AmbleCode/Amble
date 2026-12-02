import type {
  AmbleExtensionApi,
  AgentPanelSession,
  SharedConnectionInfo,
} from "../../vscode/src/connection-api";
import { parseViewMessage, type ViewUpdate } from "../../vscode/src/view";

export const editorKey = (scopeKey: string, agentId: string) => JSON.stringify([scopeKey, agentId]);

/** One independent session per presentation; switching hosts retires authority immediately. */
export function createAgentSurface(deps: {
  api: AmbleExtensionApi;
  post(value: unknown): void;
  openEditor(scopeKey: string, agentId: string, name: string): void;
  pinned?: { scopeKey: string; agentId: string };
}) {
  let session: AgentPanelSession | undefined;
  const runtimeSettingsAvailable = deps.api.capabilities.includes("agent-runtime-settings-v1");
  let stopSession: (() => void) | undefined;
  let scope: SharedConnectionInfo = { selected: false };
  let disposed = false;
  let epoch = 0;
  let selecting = false;
  let visible = true;
  let restoreTarget: string | undefined;
  const selections = new Map<string, string>();
  const pendingDisposals = new Set<Promise<void>>();
  const post = (update: ViewUpdate) => deps.post({ ...update, scopeKey: scope.scopeKey });
  const retire = () => {
    epoch++;
    try {
      const selected = session?.snapshot().selectedAgentId;
      if (scope.scopeKey && selected) selections.set(scope.scopeKey, selected);
    } catch {
      /* Selection retention is best effort, authority retirement is required. */
    }
    try {
      stopSession?.();
    } catch {
      /* Still dispose owned authority. */
    }
    stopSession = undefined;
    const old = session;
    session = undefined;
    selecting = false;
    if (old) {
      let pending: Promise<void>;
      try {
        pending = old.dispose().catch(() => undefined);
      } catch {
        pending = Promise.resolve();
      }
      pendingDisposals.add(pending);
      void pending.finally(() => pendingDisposals.delete(pending));
    }
  };
  const attach = (info: SharedConnectionInfo) => {
    if (disposed) return;
    retire();
    scope = info;
    deps.post({
      type: "host",
      host: info,
      pinned: !!deps.pinned,
      pinnedElsewhere: !!deps.pinned && deps.pinned.scopeKey !== info.scopeKey,
      runtimeSettingsAvailable,
    });
    if (
      !visible ||
      !info.selected ||
      !info.scopeKey ||
      (deps.pinned && deps.pinned.scopeKey !== info.scopeKey)
    )
      return;
    const owned = deps.api.createAgentSession();
    session = owned;
    const revision = epoch;
    restoreTarget = deps.pinned?.agentId ?? selections.get(info.scopeKey);
    const publish = (update: ViewUpdate) => {
      if (disposed || revision !== epoch || session !== owned) return;
      if (
        update.type === "state" &&
        restoreTarget &&
        update.state.selectedAgentId !== restoreTarget
      ) {
        const target = update.state.agents.find((agent) => agent.id === restoreTarget);
        post({
          type: "state",
          state: { ...update.state, selectedAgentId: undefined, timeline: undefined },
        });
        if (target && !selecting) {
          selecting = true;
          void owned
            .handle({ type: "selectAgent", agentId: target.id })
            .catch(() => undefined)
            .finally(() => {
              if (revision === epoch) selecting = false;
            });
        }
      } else {
        post(update);
        if (
          !deps.pinned &&
          update.type === "state" &&
          update.state.selectedAgentId === restoreTarget
        )
          restoreTarget = undefined;
      }
    };
    stopSession = owned.subscribe(publish);
    publish({ type: "state", state: owned.snapshot() });
  };
  const unsubscribe = deps.api.connection.subscribe(attach);
  attach(deps.api.connection.current());
  const receiveReady = (message: Record<string, unknown>) => {
    if (message.type === "ready" && Object.keys(message).length === 1) {
      deps.post({
        type: "host",
        host: scope,
        pinned: !!deps.pinned,
        pinnedElsewhere: !!deps.pinned && deps.pinned.scopeKey !== scope.scopeKey,
        runtimeSettingsAvailable,
      });
      if (session) {
        const state = session.snapshot();
        if (deps.pinned && state.selectedAgentId !== deps.pinned.agentId) {
          state.selectedAgentId = undefined;
          state.timeline = undefined;
        }
        post({ type: "state", state });
      }
      return true;
    }
    return false;
  };
  const receiveScoped = async (action: Record<string, unknown>, scopeKey: string) => {
    if (action.type === "openStudio" || action.type === "openDesktop") {
      if (Object.keys(action).length === 1)
        await deps.api.open(action.type === "openStudio" ? "studio" : "remoteDesktop");
      return;
    }
    if (action.type === "openEditor" && Object.keys(action).length === 2) {
      const agent = session?.snapshot().agents.find((row) => row.id === action.agentId);
      if (agent) deps.openEditor(scopeKey, agent.id, agent.name);
      return;
    }
    const parsed = parseViewMessage(action);
    if (!parsed || !session) return;
    if (parsed.type === "setAgentSetting" && !runtimeSettingsAvailable) return;
    if (
      deps.pinned &&
      ((parsed.type === "selectAgent" && parsed.agentId !== deps.pinned.agentId) ||
        ["start", "selectWorkspace", "setAgentScope"].includes(parsed.type))
    )
      return;
    if (!deps.pinned && ["selectAgent", "selectWorkspace", "start"].includes(parsed.type))
      restoreTarget = undefined;
    await session.handle(parsed);
  };
  const receive = async (raw: unknown) => {
    if (disposed || !raw || typeof raw !== "object" || Array.isArray(raw)) return;
    const message = raw as Record<string, unknown>;
    if (receiveReady(message)) return;
    if (message.type === "connect" && Object.keys(message).length === 1) {
      await deps.api.connection.choose();
      return;
    }
    // First run: Open Studio is the way to pair a computer, so it cannot require a selected host.
    if (
      message.type === "openStudio" &&
      !scope.scopeKey &&
      Object.keys(message).every((name) => name === "type" || name === "scopeKey") &&
      message.scopeKey === undefined
    ) {
      await deps.api.open("studio");
      return;
    }

    if (
      message.scopeKey !== scope.scopeKey ||
      !scope.scopeKey ||
      deps.api.connection.current().scopeKey !== scope.scopeKey
    )
      return;
    const { scopeKey: _scopeKey, ...action } = message;
    await receiveScoped(action, scope.scopeKey);
  };
  return {
    receive,
    action: (action: object) => receive({ ...action, scopeKey: scope.scopeKey }),
    setVisible(value: boolean) {
      if (visible === value) return;
      visible = value;
      if (!visible) retire();
      else attach(deps.api.connection.current());
    },
    async dispose() {
      disposed = true;
      try {
        unsubscribe();
      } catch {
        /* Continue cleanup. */
      }
      retire();
      await Promise.all(pendingDisposals);
    },
  };
}
