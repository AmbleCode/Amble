import type { StoredAgentRecord } from "../agent-storage.js";
import type { AgentInitializationAdmission } from "../agent-manager.js";
import { mustNotResume, RESTART_RECOVERY_FAILED } from "./contracts.js";
import type { RestartRecoveryGuard } from "./authorization.js";
import { createRestartRecoveryInitialization } from "./composition.js";
import { denyRestartPlacement } from "./placement.js";

export interface RestartRecoveryAdmission {
  assertCanRun(): void;
  /** The receiving manager invokes this at its final native turn-admission boundary. */
  assertAdmissionCurrent(): Promise<void>;
}

export interface RestartRecoveryDependencies {
  /** The host's "Resume agents after restart" setting. */
  enabled(): boolean;
  /**
   * Persist that one resume is being attempted, before anything starts, so a turn that takes the
   * daemon down with it is not retried forever. Null when the record changed underneath.
   */
  claim(id: string): Promise<StoredAgentRecord | null>;
  /** Forget an unfinished turn that will not be continued. */
  abandon(id: string): Promise<void>;
  list(): Promise<StoredAgentRecord[]>;
  get(id: string): Promise<StoredAgentRecord | null>;
  isRunning(id: string): boolean;
  restore(id: string, initializationAdmission: AgentInitializationAdmission): Promise<void>;
  authorize(record: StoredAgentRecord): Promise<RestartRecoveryGuard>;
  /** The prompt to continue with, read when each agent continues so a changed setting applies. */
  prompt(id: string): string | Promise<string>;
  continue(id: string, prompt: string, admission: RestartRecoveryAdmission): Promise<void>;
  failed(id: string, code: string): Promise<void>;
  warn(id: string, code: string): void;
  /** Provider processes that kept working while no daemon ran. */
  processes?: {
    isInterrupted(id: string): boolean;
    wasTakenOver(id: string): boolean;
    discard(id: string): Promise<void>;
    discardUnclaimed(): Promise<void>;
  };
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
          const turnId = candidate.restartRecovery?.turnId;
          try {
            await this.recoverAgent(candidate, intent);
          } catch {
            await this.reportFailure(candidate.id, turnId);
          }
        }
      }),
    );
    // Whatever recovery did not reopen has nobody to answer to.
    if (!this.stopped) await this.dependencies.processes?.discardUnclaimed();
  }

  /**
   * Reopens the agent on the process that kept working, under the same authority checks as a
   * resume. It gets no prompt and the turn is not marked resumed. False means resume as usual.
   */
  private async takeOver(found: StoredAgentRecord, intent: string): Promise<boolean> {
    const { processes } = this.dependencies;
    if (!processes?.isInterrupted(found.id)) return false;
    if (found.restartRecovery?.stopped) {
      await processes.discard(found.id);
      return false;
    }
    try {
      const guard = await this.dependencies.authorize(found);
      await this.restore(found, guard, intent);
    } catch (error) {
      await processes.discard(found.id);
      throw error;
    }
    return processes.wasTakenOver(found.id);
  }

  private async restore(
    record: StoredAgentRecord,
    guard: RestartRecoveryGuard,
    pinnedIntent: string,
  ): Promise<void> {
    const assertRunning = () => {
      if (this.stopped) throw new Error("Agent manager is shutting down");
    };
    assertRunning();
    guard();
    const initializationAdmission = createRestartRecoveryInitialization({
      record,
      guard,
      getRecord: (id) => this.dependencies.get(id),
      assertCanRun: () => {
        // Native promotion deliberately removes the inert history runtime.
        // The original prospective candidate checks own this interval; the
        // ordinary observed-live guard still owns before/after restore and prompts.
        assertRunning();
        if (this.dependencies.isRunning(record.id)) denyRestartPlacement();
      },
      assertIntent: (saved) => {
        if (!pending(saved) || !sameIntent(saved, pinnedIntent)) denyRestartPlacement();
      },
    });
    await this.dependencies.restore(record.id, initializationAdmission);
  }

  private async recoverAgent(candidate: StoredAgentRecord, intent: string): Promise<void> {
    const found = await this.current(candidate.id);
    if (!found || !sameIntent(found, intent)) return;
    if (await this.takeOver(found, intent)) return;
    if (!this.dependencies.enabled() || mustNotResume(found.restartRecovery)) {
      await this.dependencies.abandon(candidate.id);
      return;
    }
    const current = await this.dependencies.claim(candidate.id);
    if (!current) return;
    const pinnedIntent = JSON.stringify(current.restartRecovery ?? {});
    const originalGuard = await this.dependencies.authorize(current);
    const assertCanRun = () => {
      if (this.stopped) throw new Error("Agent manager is shutting down");
      originalGuard();
    };
    assertCanRun();
    await this.restore(current, originalGuard, pinnedIntent);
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
    const prompt = await this.dependencies.prompt(candidate.id);
    assertCurrent();
    await this.dependencies.continue(candidate.id, prompt, {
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

  private async reportFailure(id: string, turnId: string | undefined): Promise<void> {
    if (this.stopped) return;
    this.dependencies.warn(id, RESTART_RECOVERY_FAILED);
    const latest = await this.current(id);
    // The claim changed the stored intent; only a different turn makes this failure stale.
    if (!latest || latest.restartRecovery?.turnId !== turnId) return;
    await this.dependencies.failed(id, RESTART_RECOVERY_FAILED).catch(() => {
      this.dependencies.warn(id, RESTART_RECOVERY_FAILED);
    });
  }
}
