import {
  HarnessExperimentSnapshotSchema,
  HarnessExperimentSelectionSnapshotSchema,
  type HarnessExperimentKind,
  type HarnessExperimentSelectionSnapshot,
  type HarnessExperimentSnapshot,
} from "@getpaseo/protocol/harness-experiments";

export interface HarnessExperimentClient {
  getHarnessExperiment(projectId: string): Promise<HarnessExperimentSnapshot>;
  setHarnessExperiment(
    projectId: string,
    input: { enabled: boolean },
  ): Promise<HarnessExperimentSnapshot>;
  getHarnessExperimentSelection?(projectId: string): Promise<HarnessExperimentSelectionSnapshot>;
  setHarnessExperimentSelection?(
    projectId: string,
    input: { enabled: boolean; harness: HarnessExperimentKind },
  ): Promise<HarnessExperimentSelectionSnapshot>;
}

export interface HarnessSettingsContext {
  client: HarnessExperimentClient | null;
  projectId: string | null;
  active: boolean;
  connected: boolean;
  supported: boolean;
  selectionSupported?: boolean;
  owner: boolean;
}

export interface HarnessSettingsState {
  projectId: string | null;
  status: "idle" | "blocked" | "loading" | "ready" | "saving" | "error";
  reason: "offline" | "unsupported" | "owner" | "project" | null;
  snapshot: HarnessExperimentSnapshot | HarnessExperimentSelectionSnapshot | null;
  error: "denied" | "conflict" | "load" | "save_unknown" | null;
}

function blockedReason(context: HarnessSettingsContext): HarnessSettingsState["reason"] {
  if (!context.connected || !context.client) return "offline";
  if (!context.owner) return "owner";
  if (!context.supported) return "unsupported";
  if (!context.projectId) return "project";
  return null;
}

function denied(error: unknown): boolean {
  // Arbitrary server/provider error text must never become interface copy.
  return error instanceof Error && /(?:denied|unauthorized|forbidden)/i.test(error.message);
}

function unchangedHarness(
  snapshot: HarnessSettingsState["snapshot"],
  harness: HarnessExperimentKind,
  enabled: boolean,
): boolean {
  if (!snapshot || snapshot.enabled !== enabled) return false;
  return !enabled || snapshot.version !== 2 || snapshot.harness === harness;
}

function canChangeHarness(
  context: HarnessSettingsContext,
  state: HarnessSettingsState,
  harness: HarnessExperimentKind,
  enabled: boolean,
): boolean {
  if (blockedReason(context) || state.status !== "ready") return false;
  if (unchangedHarness(state.snapshot, harness, enabled)) return false;
  return state.snapshot?.version !== 2 || !state.snapshot.projectOccupied;
}

function saveError(error: unknown): HarnessSettingsState["error"] {
  if (denied(error)) return "denied";
  if (error instanceof Error && error.message === "HARNESS_EXPERIMENT_CONFLICT") return "conflict";
  return "save_unknown";
}

/** One settings view; asynchronous replies belong to the exact selected context. */
export function openHarnessExperimentSettings() {
  let context: HarnessSettingsContext | null = null;
  let generation = 0;
  let state: HarnessSettingsState = {
    projectId: null,
    status: "idle",
    reason: null,
    snapshot: null,
    error: null,
  };
  const listeners = new Set<() => void>();
  const publish = (next: HarnessSettingsState) => {
    state = next;
    for (const listener of listeners) listener();
  };
  const validSnapshot = (snapshot: unknown, projectId: string, selection: boolean) => {
    const schema = selection
      ? HarnessExperimentSelectionSnapshotSchema
      : HarnessExperimentSnapshotSchema;
    const result = schema.safeParse(snapshot);
    if (!result.success || result.data.projectId !== projectId)
      throw new Error("HARNESS_EXPERIMENT_SCOPE_MISMATCH");
    return result.data;
  };
  const isCurrent = (epoch: number) => generation === epoch && context?.active === true;

  async function refresh() {
    if (!context?.active || blockedReason(context) || state.status === "saving") return;
    const client = context.client;
    const projectId = context.projectId;
    if (!client || !projectId) return;
    const epoch = ++generation;
    publish({ ...state, projectId, status: "loading", reason: null, error: null });
    try {
      const selection = context.selectionSupported === true;
      if (selection && !client.getHarnessExperimentSelection)
        throw new Error("HARNESS_EXPERIMENT_UNAVAILABLE");
      const snapshot = validSnapshot(
        selection && client.getHarnessExperimentSelection
          ? await client.getHarnessExperimentSelection(projectId)
          : await client.getHarnessExperiment(projectId),
        projectId,
        selection,
      );
      if (isCurrent(epoch))
        publish({ projectId, snapshot, status: "ready", reason: null, error: null });
    } catch (error) {
      if (isCurrent(epoch))
        publish({ ...state, status: "error", error: denied(error) ? "denied" : "load" });
    }
  }

  async function setHarness(harness: HarnessExperimentKind, enabled: boolean) {
    if (!context?.active || !canChangeHarness(context, state, harness, enabled)) return;
    const { client, projectId } = context;
    if (!client || !projectId) return;
    const selection = context.selectionSupported === true;
    if (!selection && harness !== "adaptive") return;
    const epoch = ++generation;
    // Keep the acknowledged setting until persistence is confirmed.
    publish({ ...state, status: "saving", error: null });
    try {
      if (selection && !client.setHarnessExperimentSelection)
        throw new Error("HARNESS_EXPERIMENT_UNAVAILABLE");
      const snapshot = validSnapshot(
        selection && client.setHarnessExperimentSelection
          ? await client.setHarnessExperimentSelection(projectId, { enabled, harness })
          : await client.setHarnessExperiment(projectId, { enabled }),
        projectId,
        selection,
      );
      if (isCurrent(epoch))
        publish({ projectId, snapshot, status: "ready", reason: null, error: null });
    } catch (error) {
      if (isCurrent(epoch))
        publish({
          ...state,
          status: "error",
          error: saveError(error),
        });
    }
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    setContext(next: HarnessSettingsContext) {
      if (
        context &&
        (Object.keys(next) as Array<keyof HarnessSettingsContext>).every(
          (key) => context?.[key] === next[key],
        )
      )
        return;
      const sameScope = context?.client === next.client && context?.projectId === next.projectId;
      context = next;
      generation++;
      const reason = blockedReason(next);
      let status: HarnessSettingsState["status"] = "loading";
      if (!next.active) status = "idle";
      else if (reason) status = "blocked";
      publish({
        projectId: next.projectId,
        status,
        reason,
        snapshot: sameScope ? state.snapshot : null,
        error: null,
      });
      if (next.active && !reason) void refresh();
    },
    deactivate() {
      if (context) context = { ...context, active: false };
      generation++;
    },
    refresh,
    setHarness,
    setEnabled: (enabled: boolean) => setHarness("adaptive", enabled),
  };
}
