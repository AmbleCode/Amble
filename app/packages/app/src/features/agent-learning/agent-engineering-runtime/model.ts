import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import {
  AgentEngineeringRuntimeResultSchema,
  type AgentEngineeringRuntimeInput,
  type AgentEngineeringRuntimeResult,
  type RunEvidenceRecord,
  type ProviderConformanceReport,
  type ProviderRuntimeIdentity,
  type ProviderCapability,
  type ProgressSnapshot,
} from "@getpaseo/protocol/agent-engineering-runtime";

export type EngineeringRuntimeClient = Pick<DaemonClient, "agentEngineering">;
export interface RuntimeViewScope {
  computerId: string;
  projectId: string;
  workspaceId: string;
  agentId: string;
  cwd: string;
}
export interface RuntimeViewContext {
  scope: RuntimeViewScope | null;
  client: EngineeringRuntimeClient | null;
  active: boolean;
  connected: boolean;
  supported: boolean;
  canRead: boolean;
  /** Recheck current client, placement and host permissions at dispatch and delivery. */
  current(): boolean;
}
type Section = "run" | "provider" | "progress";
export interface RuntimeViewState {
  status: "idle" | "loading" | "ready" | "unavailable" | "denied" | "failed";
  busy: boolean;
  record: RunEvidenceRecord | null;
  report: ProviderConformanceReport | null;
  snapshot: ProgressSnapshot | null;
  errors: Record<Section, string | null>;
}
const empty = (status: RuntimeViewState["status"]): RuntimeViewState => ({
  status,
  busy: false,
  record: null,
  report: null,
  snapshot: null,
  errors: { run: null, provider: null, progress: null },
});
const scopeKey = (value: RuntimeViewScope | null) =>
  value
    ? JSON.stringify([
        value.computerId,
        value.projectId,
        value.workspaceId,
        value.agentId,
        value.cwd,
      ])
    : "unavailable";
function valueScope(result: AgentEngineeringRuntimeResult) {
  if (result.action === "run.inspect") return result.record?.scope;
  if (result.action === "progress.inspect") return result.snapshot?.scope;
  return result.report?.scope;
}
function section(input: AgentEngineeringRuntimeInput): Section {
  if (input.action.startsWith("provider.")) return "provider";
  if (input.action === "run.inspect") return "run";
  return "progress";
}
function assertResultScope(result: AgentEngineeringRuntimeResult, scope: RuntimeViewScope) {
  const target = valueScope(result);
  if (
    target &&
    (target.computerId !== scope.computerId ||
      target.projectId !== scope.projectId ||
      target.workspaceId !== scope.workspaceId ||
      target.agentId !== scope.agentId)
  )
    throw new Error("AGENT_ENGINEERING_RUNTIME_CHANGED");
}
function applyResults(
  next: RuntimeViewState,
  inputs: AgentEngineeringRuntimeInput[],
  results: PromiseSettledResult<AgentEngineeringRuntimeResult>[],
) {
  for (const [index, result] of results.entries()) {
    const target = section(inputs[index]!);
    if (result.status === "rejected") {
      next.errors[target] = "Evidence is unavailable. Check access and refresh.";
      if (target === "run") next.record = null;
      else if (target === "provider") next.report = null;
      else next.snapshot = null;
    } else if (result.value.action === "run.inspect") next.record = result.value.record;
    else if (result.value.action === "progress.inspect") next.snapshot = result.value.snapshot;
    else next.report = result.value.report;
  }
  if (results.every((result) => result.status === "rejected")) next.status = "failed";
}

/** Explicit status reads only. No polling, inference, check execution or hidden diagnostics. */
export function openAgentEngineeringRuntimeModel() {
  let context: RuntimeViewContext | null = null,
    generation = 0;
  let state = empty("idle");
  const listeners = new Set<() => void>();
  const publish = (next: RuntimeViewState) => {
    state = next;
    for (const listener of listeners) listener();
  };
  const usable = () =>
    !!(
      context?.scope &&
      context.client &&
      context.active &&
      context.connected &&
      context.supported &&
      context.canRead &&
      context.current()
    );
  const run = async (inputs: AgentEngineeringRuntimeInput[]) => {
    if (!usable() || state.busy || !context?.scope || !context.client) return;
    const scope = { ...context.scope },
      client = context.client;
    const token = generation,
      key = scopeKey(scope);
    const current = () =>
      token === generation &&
      context?.client === client &&
      scopeKey(context.scope) === key &&
      usable();
    publish({
      ...state,
      status: "loading",
      busy: true,
      errors: {
        ...state.errors,
        ...Object.fromEntries(inputs.map((input) => [section(input), null])),
      },
    });
    const results = await Promise.allSettled(
      inputs.map(async (input) => {
        if (!current()) throw new Error("AGENT_ENGINEERING_RUNTIME_CHANGED");
        const raw = await client.agentEngineering({
          projectId: scope.projectId,
          workspaceId: scope.workspaceId,
          agentId: scope.agentId,
          cwd: scope.cwd,
          input,
        });
        if (!current()) throw new Error("AGENT_ENGINEERING_RUNTIME_CHANGED");
        const result = AgentEngineeringRuntimeResultSchema.parse(raw);
        if (result.action !== input.action) throw new Error("AGENT_ENGINEERING_RUNTIME_CHANGED");
        assertResultScope(result, scope);
        return result;
      }),
    );
    if (!current()) {
      if (token === generation && context?.client === client && scopeKey(context.scope) === key)
        publish(empty(context.canRead ? "unavailable" : "denied"));
      return;
    }
    const next: RuntimeViewState = {
      ...state,
      status: "ready",
      busy: false,
      errors: { ...state.errors },
    };
    const returnedRuns = new Set(
      results.flatMap((result) =>
        result.status === "fulfilled" && valueScope(result.value)
          ? [valueScope(result.value)!.runId]
          : [],
      ),
    );
    if (returnedRuns.size > 1) {
      const changed = "The current task changed. Refresh its evidence.";
      publish({
        ...empty("failed"),
        errors: { run: changed, provider: changed, progress: changed },
      });
      return;
    }
    const returnedRun = [...returnedRuns][0];
    if (returnedRun) {
      if (next.record?.scope.runId !== returnedRun) next.record = null;
      if (next.report?.scope.runId !== returnedRun) next.report = null;
      if (next.snapshot?.scope.runId !== returnedRun) next.snapshot = null;
    }
    applyResults(next, inputs, results);
    publish(next);
  };
  const refresh = () =>
    run([
      { action: "run.inspect" },
      { action: "provider.inspect" },
      { action: "progress.inspect" },
    ]);
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setContext(next: RuntimeViewContext) {
      const changed =
        !context ||
        scopeKey(context.scope) !== scopeKey(next.scope) ||
        context.client !== next.client ||
        context.active !== next.active ||
        context.connected !== next.connected ||
        context.supported !== next.supported ||
        context.canRead !== next.canRead;
      context = { ...next, scope: next.scope ? { ...next.scope } : null };
      if (!changed) return;
      generation++;
      if (!next.canRead) publish(empty("denied"));
      else if (!next.scope || !next.client || !next.connected || !next.supported)
        publish(empty("unavailable"));
      else if (!next.active) publish(empty("idle"));
      else {
        publish(empty("idle"));
        void refresh();
      }
    },
    refresh,
    refreshRun: () => run([{ action: "run.inspect" }]),
    refreshProvider: () => run([{ action: "provider.inspect" }]),
    refreshProgress: () => run([{ action: "progress.inspect" }]),
    diagnose(capability: ProviderCapability, expected: ProviderRuntimeIdentity) {
      if (
        !usable() ||
        state.busy ||
        !state.report?.runtime ||
        JSON.stringify(state.report.runtime) !== JSON.stringify(expected) ||
        !state.report.capabilities.some(
          (item) => item.capability === capability && item.diagnosticAvailable,
        )
      )
        return Promise.resolve();
      return run([{ action: "provider.diagnose", capability, expected }]);
    },
    close() {
      generation++;
      context = null;
      publish(empty("idle"));
    },
  };
}
