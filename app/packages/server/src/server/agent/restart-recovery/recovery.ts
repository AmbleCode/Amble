import type { StoredAgentRecord } from "../agent-storage.js";
import type { AgentInitializationAdmission } from "../agent-manager.js";
import { RESTART_RECOVERY_FAILED } from "./contracts.js";
import type { RestartRecoveryGuard } from "./authorization.js";
import { createRestartRecoveryInitialization } from "./composition.js";
import { denyRestartPlacement } from "./placement.js";

export interface RestartRecoveryAdmission {
  assertCanRun(): void;
  /** The receiving manager invokes this at its final native turn-admission boundary. */
  assertAdmissionCurrent(): Promise<void>;
}

export interface RestartRecoveryDependencies {
  list(): Promise<StoredAgentRecord[]>;
  get(id: string): Promise<StoredAgentRecord | null>;
  isRunning(id: string): boolean;
  restore(id: string, initializationAdmission: AgentInitializationAdmission): Promise<void>;
  authorize(record: StoredAgentRecord): Promise<RestartRecoveryGuard>;
  /** The prompt to continue with, read when each agent continues so a changed setting applies. */
  prompt(): string;
  continue(id: string, prompt: string, admission: RestartRecoveryAdmission): Promise<void>;
  failed(id: string, code: string): Promise<void>;
  warn(id: string, code: string): void;
}

export function isRestartRecoveryPending(record: StoredAgentRecord): boolean {
  return (
    !record.archivedAt &&
    !record.internal &&
    !!record.persistence?.sessionId &&
    !record.restartRecovery?.requiresLiveSession &&
    (record.restartRecovery !== undefined || record.lastStatus === "running")
  );
}

const pending = isRestartRecoveryPending;

function sameIntent(record: StoredAgentRecord, intent: string): boolean {
  return JSON.stringify(record.restartRecovery ?? {}) === intent;
}

/** Recovery restores only unfinished work and starts after host services are ready. */
export class AgentRestartRecovery {
  private stopped = false;
  private task?: Promise<void>;

  constructor(private readonly dependencies: RestartRecoveryDependencies) {}

  start(): Promise<void> {
    return (this.task ??= this.recover());
  }

  stop(): void {
    this.stopped = true;
  }

  private async current(id: string): Promise<StoredAgentRecord | null> {
    const record = await this.dependencies.get(id);
    if (this.stopped || !record || !pending(record) || this.dependencies.isRunning(id)) return null;
    return record;
  }

  private async recover(): Promise<void> {
    const candidates = (await this.dependencies.list()).filter(pending);
    // Bound startup load without delaying daemon readiness or awaiting whole turns.
    let cursor = 0;
    await Promise.all(
      Array.from({ length: Math.min(2, candidates.length) }, async () => {
        while (!this.stopped && cursor < candidates.length) {
          const candidate = candidates[cursor++];
          const intent = JSON.stringify(candidate.restartRecovery ?? {});
          try {
            await this.recoverAgent(candidate, intent);
          } catch {
            await this.reportFailure(candidate, intent);
          }
        }
      }),
    );
  }

  private async recoverAgent(candidate: StoredAgentRecord, intent: string): Promise<void> {
    const current = await this.current(candidate.id);
    if (!current || !sameIntent(current, intent)) return;
    const pinnedIntent = JSON.stringify(current.restartRecovery ?? {});
    const originalGuard = await this.dependencies.authorize(current);
    const assertCanRun = () => {
      if (this.stopped) throw new Error("Agent manager is shutting down");
      originalGuard();
    };
    assertCanRun();
    const initializationAdmission = createRestartRecoveryInitialization({
      record: current,
      guard: originalGuard,
      getRecord: (id) => this.dependencies.get(id),
      assertCanRun: () => {
        // Native promotion deliberately removes the inert history runtime.
        // The original prospective candidate checks own this interval; the
        // ordinary observed-live guard still owns before/after restore and prompts.
        if (this.stopped) throw new Error("Agent manager is shutting down");
        if (this.dependencies.isRunning(candidate.id)) denyRestartPlacement();
      },
      assertIntent: (saved) => {
        if (!pending(saved) || !sameIntent(saved, pinnedIntent)) denyRestartPlacement();
      },
    });
    await this.dependencies.restore(candidate.id, initializationAdmission);
    assertCanRun();
    await originalGuard.assertExecutionPlacement();
    const latest = await this.current(candidate.id);
    if (!latest || !sameIntent(latest, pinnedIntent)) return;
    assertCanRun();
    const latestGuard = await this.dependencies.authorize(latest);
    const assertCurrent = () => {
      assertCanRun();
      latestGuard();
    };
    assertCurrent();
    await this.dependencies.continue(candidate.id, this.dependencies.prompt(), {
      assertCanRun: assertCurrent,
      assertAdmissionCurrent: async () => {
        assertCurrent();
        const saved = await this.dependencies.get(candidate.id);
        if (
          !saved ||
          !pending(saved) ||
          JSON.stringify(saved.restartRecovery ?? {}) !== pinnedIntent
        )
          throw new Error("DEVELOPER_ACCESS_DENIED");
        await latestGuard.assertExecutionPlacement();
        // A fresh guard must never replace the placement approved before restore.
        // Keep the original pin as the final asynchronous execution check.
        await originalGuard.assertExecutionPlacement();
        assertCurrent();
      },
    });
  }

  private async reportFailure(candidate: StoredAgentRecord, intent: string): Promise<void> {
    if (this.stopped) return;
    this.dependencies.warn(candidate.id, RESTART_RECOVERY_FAILED);
    const latest = await this.current(candidate.id);
    if (!latest || !sameIntent(latest, intent)) return;
    await this.dependencies.failed(candidate.id, RESTART_RECOVERY_FAILED).catch(() => {
      this.dependencies.warn(candidate.id, RESTART_RECOVERY_FAILED);
    });
  }
}
