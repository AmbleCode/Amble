// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { AgentOwner } from "../agent-owner.js";
import type { AgentStorage, StoredAgentRecord } from "../agent-storage.js";
import { mustNotResume } from "./contracts.js";
interface Dependencies {
  storage: AgentStorage;
  settings(): { enabled: boolean; prompt: string };
  eligible(record: StoredAgentRecord): Promise<boolean>;
  /** Whether a stored owner is still an Owner of this computer. Daemon owners never are. */
  ownerEligible?(owner: AgentOwner): boolean;
  /**
   * COMPAT(amble): records whose unfinished turn Amble's AgentRestartRecovery resumes
   * (it needs the persisted `running` status and its intent). This resume never touches them.
   */
  claimed?(record: StoredAgentRecord): boolean;
  dispatch(agentId: string, prompt: string): Promise<unknown>;
  report(agentId: string, error: unknown): void;
}
export function createRestartRecovery(deps: Dependencies) {
  // Candidates are chosen at startup; each settles once its resume was sent or abandoned.
  const resuming = new Map<string, { promise: Promise<void>; resolve(): void }>();
  const eligible = async (record: StoredAgentRecord) =>
    !record.archivedAt &&
    !record.internal &&
    !mustNotResume(record.restartRecovery) &&
    (!record.owner || deps.ownerEligible?.(record.owner) === true) &&
    (await deps.eligible(record));
  async function resume(agentId: string) {
    const record = await deps.storage.get(agentId);
    if (!record?.resumeOnStartup) return;
    await deps.storage.upsert({ ...record, resumeOnStartup: false });
    if (!deps.settings().enabled || !(await eligible(record))) return;
    await deps.dispatch(agentId, deps.settings().prompt);
  }
  return {
    /** Choose candidates before anything else reads or repairs persisted running status. */
    async prepareStartup() {
      // Startup recovery repairs persisted running status once before agents are restored.
      for (const record of await deps.storage.listAll()) {
        // COMPAT(amble): a record whose unfinished turn Amble's own recovery resumes keeps its
        // persisted `running` status whatever this setting says. Every other stale active record
        // is closed, and with resume disabled none is marked for resume.
        if (deps.claimed?.(record)) {
          if (record.resumeOnStartup)
            await deps.storage.upsert({ ...record, resumeOnStartup: false });
          continue;
        }
        const pending =
          deps.settings().enabled &&
          (record.resumeOnStartup === true || record.lastStatus === "running") &&
          (await eligible(record));
        const lastStatus =
          record.lastStatus === "running" || record.lastStatus === "initializing"
            ? "closed"
            : record.lastStatus;
        // Each upsert is an fsync'd atomic write and the daemon does not listen until this loop
        // ends, so skip records that would not change. Large histories are mostly archived agents.
        if (Boolean(record.resumeOnStartup) !== pending || record.lastStatus !== lastStatus) {
          await deps.storage.upsert({ ...record, resumeOnStartup: pending, lastStatus });
        }
        if (pending) {
          let resolve!: () => void;
          const promise = new Promise<void>((settle) => {
            resolve = settle;
          });
          resuming.set(record.id, { promise, resolve });
        }
      }
    },
    async captureRunningAgents() {
      await deps.storage.flush();
      // Shutdown recovery captures running state once before the daemon exits.
      for (const record of await deps.storage.listAll()) {
        if (record.lastStatus === "running" && !deps.claimed?.(record) && (await eligible(record)))
          await deps.storage.upsert({ ...record, resumeOnStartup: deps.settings().enabled });
      }
    },
    /** Resume every candidate in the background; a slow provider holds back only its agent. */
    resumePending() {
      for (const [agentId, settled] of resuming) {
        void resume(agentId)
          .catch((error) => deps.report(agentId, error))
          .finally(() => {
            resuming.delete(agentId);
            settled.resolve();
          });
      }
    },
    /** Wait until this agent's resume was sent or abandoned. Others return at once. */
    async waitForResume(agentId: string, signal: AbortSignal) {
      const settled = resuming.get(agentId);
      if (!settled) return;
      let abort!: () => void;
      const aborted = new Promise<never>((_resolve, reject) => {
        abort = () => reject(signal.reason);
        if (signal.aborted) abort();
        else signal.addEventListener("abort", abort, { once: true });
      });
      try {
        await Promise.race([settled.promise, aborted]);
      } finally {
        signal.removeEventListener("abort", abort);
      }
    },
  };
}

// Amble restart-recovery contracts, authorization and composition.
export { describeCutOffStep, withCutOffStep } from "./cut-off.js";
export {
  createEffectFencePreToolUseHook,
  currentEffectFences,
  EffectFenceStore,
  reconcileUncertain,
  setEffectFences,
  withFenceNote,
} from "./effect-fence.js";
export {
  RestartRecoverySchema,
  storedRestartRecovery,
  RESTART_RECOVERY_FAILED,
  RESTART_RECOVERY_PROMPT,
  mustNotResume,
  resolveRestartRecoveryPrompt,
  type RestartRecovery,
} from "./contracts.js";
export {
  AgentRestartRecovery,
  isRestartRecoveryPending,
  type RestartRecoveryDependencies,
  type RestartRecoveryAdmission,
} from "./recovery.js";
export {
  createRestartRecoveryAuthorization,
  createRestartRecoveryInitialization,
  createRestartRecoveryContinuation,
  type RestartRecoveryContinuationManager,
  type RestartRecoveryContinuationOptions,
} from "./composition.js";
export {
  authorizeRestartRecovery,
  type RestartRecoveryAuthority,
  type RestartRecoveryGuard,
} from "./authorization.js";
export type {
  RestartRecoveryExecution,
  RestartRecoveryLiveExecution,
  RestartRecoveryPlacement,
} from "./placement.js";
