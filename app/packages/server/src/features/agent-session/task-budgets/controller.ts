import {
  TaskBudgetLimitsSchema,
  type TaskBudgetLimits,
  type TaskBudgetSnapshot,
} from "@getpaseo/protocol/task-budgets";
export const TASK_BUDGET_LABEL = "lyre.taskBudget";
const OFF: TaskBudgetLimits = { runningSeconds: null, reportedCostUsd: null };
export function readTaskBudgetLimits(value?: string): TaskBudgetLimits {
  try {
    return TaskBudgetLimitsSchema.parse(JSON.parse(value ?? "null"));
  } catch {
    return { ...OFF };
  }
}
interface Entry {
  snapshot: TaskBudgetSnapshot;
  timer?: ReturnType<typeof setTimeout>;
}
/** One entry per active or most recent task; no provider or orchestration ownership. */
export class TaskBudgetController {
  private entries = new Map<string, Entry>();
  private disposed = false;
  constructor(
    private readonly ports: {
      cancel(agentId: string, runId: string): Promise<"settled" | "refused" | "not_running">;
      current(agentId: string, runId: string): boolean;
      changed?(agentId: string): void;
    },
  ) {}
  snapshot(agentId: string, limits: TaskBudgetLimits, _provider = "unknown"): TaskBudgetSnapshot {
    const snapshot = this.entries.get(agentId)?.snapshot;
    return snapshot
      ? { ...snapshot, limits: { ...limits } }
      : {
          limits: { ...limits },
          runId: null,
          startedAt: null,
          reportedAt: null,
          endedAt: null,
          accounting: "native_unknown",
          reportedCostUsd: null,
          inputTokens: null,
          outputTokens: null,
          missingCoverage: true,
          costStopSupported: false,
          stop: "off",
          reason: null,
        };
  }
  start(
    agentId: string,
    runId: string,
    provider: string,
    limits: TaskBudgetLimits,
    startedAt: Date,
  ) {
    if (this.disposed || this.entries.get(agentId)?.snapshot.runId === runId) return;
    this.clear(agentId);
    const entry: Entry = {
      snapshot: {
        ...this.snapshot(agentId, limits, provider),
        runId,
        startedAt: startedAt.toISOString(),
        // The managed remote runtime reports completed request deltas; native providers
        // only expose whole-context snapshots and stay unknown.
        accounting: provider === "remote-managed" ? "managed_request_deltas" : "native_unknown",
        // Cost stops belonged to the removed hosted Amble AI provider; only the time limit arms.
        stop: limits.runningSeconds !== null ? "armed" : "off",
      },
    };
    this.entries.set(agentId, entry);
    this.arm(agentId, entry);
  }
  configure(agentId: string, limits: TaskBudgetLimits) {
    const entry = this.entries.get(agentId);
    if (!entry) return;
    entry.snapshot.limits = { ...limits };
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = undefined;
    if (entry.snapshot.stop === "armed" || entry.snapshot.stop === "off") {
      entry.snapshot.stop =
        limits.runningSeconds !== null ||
        (entry.snapshot.costStopSupported && limits.reportedCostUsd !== null)
          ? "armed"
          : "off";
      this.arm(agentId, entry);
      this.checkCost(agentId, entry);
    }
  }
  private arm(agentId: string, entry: Entry) {
    const seconds = entry.snapshot.limits.runningSeconds;
    if (
      seconds === null ||
      !entry.snapshot.runId ||
      !this.ports.current(agentId, entry.snapshot.runId)
    )
      return;
    const delay = Math.max(0, Date.parse(entry.snapshot.startedAt!) + seconds * 1000 - Date.now());
    entry.timer = setTimeout(() => {
      entry.timer = undefined;
      void this.stop(agentId, entry, "running_time");
    }, delay);
    entry.timer.unref?.();
  }
  /** Only completed managed API request deltas qualify. Native snapshots never enter here. */
  report(
    agentId: string,
    runId: string,
    usage: { totalCostUsd?: number; inputTokens?: number; outputTokens?: number },
  ) {
    const entry = this.entries.get(agentId);
    if (
      !entry ||
      entry.snapshot.runId !== runId ||
      entry.snapshot.accounting !== "managed_request_deltas" ||
      !this.ports.current(agentId, runId)
    )
      return;
    entry.snapshot.reportedAt = new Date().toISOString();
    for (const key of ["totalCostUsd", "inputTokens", "outputTokens"] as const) {
      const value = usage[key];
      const target = key === "totalCostUsd" ? "reportedCostUsd" : key;
      if (typeof value === "number" && Number.isFinite(value) && value >= 0)
        entry.snapshot[target] = (entry.snapshot[target] ?? 0) + value;
      else entry.snapshot.missingCoverage = true;
    }
    // Known deltas remain a partial lower bound: in-flight/unknown requests and helpers are excluded.
    this.ports.changed?.(agentId);
    this.checkCost(agentId, entry);
  }
  private checkCost(agentId: string, entry: Entry) {
    const limit = entry.snapshot.limits.reportedCostUsd,
      cost = entry.snapshot.reportedCostUsd;
    if (limit !== null && cost !== null && cost >= limit)
      void this.stop(agentId, entry, "reported_cost");
  }
  private async stop(agentId: string, entry: Entry, reason: "running_time" | "reported_cost") {
    const runId = entry.snapshot.runId;
    if (
      this.disposed ||
      this.entries.get(agentId) !== entry ||
      !runId ||
      !this.ports.current(agentId, runId) ||
      !["armed", "off"].includes(entry.snapshot.stop)
    )
      return;
    entry.snapshot.stop = "requested";
    entry.snapshot.reason = reason;
    this.ports.changed?.(agentId);
    try {
      const result = await this.ports.cancel(agentId, runId);
      if (this.disposed || this.entries.get(agentId) !== entry) return;
      entry.snapshot.stop = result === "refused" ? "refused" : "execution_stopped";
    } catch {
      if (this.entries.get(agentId) === entry) entry.snapshot.stop = "refused";
    }
    this.ports.changed?.(agentId);
  }
  finish(agentId: string, runId: string) {
    const entry = this.entries.get(agentId);
    if (!entry || entry.snapshot.runId !== runId) return;
    entry.snapshot.endedAt ??= new Date().toISOString();
    if (entry.timer) clearTimeout(entry.timer);
    entry.timer = undefined;
    if (entry.snapshot.stop === "requested") entry.snapshot.stop = "execution_stopped";
  }
  clear(agentId: string) {
    const entry = this.entries.get(agentId);
    if (entry?.timer) clearTimeout(entry.timer);
    this.entries.delete(agentId);
  }
  dispose() {
    this.disposed = true;
    for (const id of this.entries.keys()) this.clear(id);
  }
}
