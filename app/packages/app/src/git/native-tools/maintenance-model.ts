import type { GitToolsMaintenance } from "@getpaseo/protocol/git-tools";

export type MaintenanceRequest =
  | { action: "plan" | "status" | "cancel" }
  | { action: "run"; confirmation: { repositoryPath: string; commands: string[] } };

export type MaintenancePhase =
  | "idle"
  | "planning"
  | "review"
  | "running"
  | "done"
  | "failed"
  | "cancelled"
  | "unavailable";

export interface MaintenanceView {
  phase: MaintenancePhase;
  /** Latest host state: the plan while reviewing, then the running or finished job. */
  job: GitToolsMaintenance | null;
}

export interface MaintenanceModelOptions {
  call(request: MaintenanceRequest): Promise<GitToolsMaintenance>;
  /** Called once after a completed run so the caller can retry the original read. */
  onComplete(): void;
  pollMilliseconds?: number;
}

/**
 * View-scoped owner of the "Optimize repository" flow. The host owns authority, the
 * command list and single-flight; this only sequences plan, explicit confirmation, polling
 * and cancel. Nothing runs until `confirm()` follows a reviewed plan.
 */
export function openMaintenanceModel(options: MaintenanceModelOptions) {
  const pollMilliseconds = options.pollMilliseconds ?? 1000;
  let view: MaintenanceView = { phase: "idle", job: null };
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  const listeners = new Set<() => void>();
  const publish = (next: MaintenanceView) => {
    view = next;
    for (const listener of listeners) listener();
  };
  const stopTimer = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };
  const settle = (job: GitToolsMaintenance) => {
    if (job.state === "completed") {
      publish({ phase: "done", job });
      options.onComplete();
    } else if (job.state === "cancelled") publish({ phase: "cancelled", job });
    else publish({ phase: "failed", job });
  };
  const poll = (token: number) => {
    stopTimer();
    timer = setTimeout(() => {
      void (async () => {
        let job: GitToolsMaintenance;
        try {
          job = await options.call({ action: "status" });
        } catch {
          if (token === generation) publish({ phase: "failed", job: view.job });
          return;
        }
        if (token !== generation) return;
        if (job.state === "running") {
          publish({ phase: "running", job });
          poll(token);
        } else settle(job);
      })();
    }, pollMilliseconds);
  };
  return {
    getState: () => view,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    async start() {
      const token = ++generation;
      stopTimer();
      publish({ phase: "planning", job: null });
      try {
        const plan = await options.call({ action: "plan" });
        if (token !== generation) return;
        if (plan.state === "running") {
          publish({ phase: "running", job: plan });
          poll(token);
        } else publish({ phase: "review", job: plan });
      } catch {
        // Older hosts and denied scopes both fall back to the copyable command.
        if (token === generation) publish({ phase: "unavailable", job: null });
      }
    },
    async confirm() {
      const plan = view.phase === "review" ? view.job : null;
      if (!plan) return;
      const token = ++generation;
      publish({ phase: "running", job: plan });
      try {
        const job = await options.call({
          action: "run",
          confirmation: { repositoryPath: plan.repositoryPath, commands: plan.commands },
        });
        if (token !== generation) return;
        if (job.state === "running") {
          publish({ phase: "running", job });
          poll(token);
        } else settle(job);
      } catch {
        if (token === generation) publish({ phase: "failed", job: plan });
      }
    },
    async cancel() {
      if (view.phase !== "running") {
        generation++;
        stopTimer();
        publish({ phase: "idle", job: null });
        return;
      }
      try {
        const job = await options.call({ action: "cancel" });
        if (job.state !== "running") settle(job);
      } catch {
        // Polling continues and reports the real state.
      }
    },
    dismiss() {
      generation++;
      stopTimer();
      publish({ phase: "idle", job: null });
    },
    dispose() {
      generation++;
      stopTimer();
      listeners.clear();
    },
  };
}
export type MaintenanceModel = ReturnType<typeof openMaintenanceModel>;
