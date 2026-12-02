import { AGENT_MULTITASK_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
export { createTaskQueueRuntime } from "./task-queue-runtime.js";
export { registerTaskQueueTools } from "./task-queue-tools.js";
export { queueInitialAssignments } from "./initial-assignments.js";
export { TaskQueueService } from "./task-queue-service.js";
export {
  TaskQueueStore,
  QueuedTaskContractSchema,
  validateTaskGraph,
  type QueuedTask,
  type QueuedTaskContract,
  type QueuedTaskBatch,
} from "./task-queue-store.js";
export {
  MODEL_CHOICE_TIERS,
  MULTITASK_MODEL_SELECTION_GUIDANCE,
  ModelChoiceSchema,
  deriveModelSelectionHints,
  modelSelectionEnabled,
  type ModelChoice,
  type ModelSelectionHints,
} from "./model-selection.js";
export {
  TeamAssignmentStore,
  teamAssignmentDigest,
  type TeamLaunchJournal,
} from "./assignments.js";

interface TeamRun {
  token: string;
  requested: number | null;
  launched: Set<string>;
  launch?: Promise<TeamResult>;
  batch?: { requestId: string; digest: string };
}

export interface TeamResult {
  success: boolean;
  requested: number;
  started: number;
  queued?: number;
  queueRequestId?: string;
  workers: Array<{ index: number; agentId?: string; createdAgentId?: string; error?: string }>;
}

export class TeamWorkerStartError extends Error {
  constructor(public readonly agentId: string | undefined) {
    super("Worker failed to start");
  }
}

const runs = new WeakMap<object, Map<string, TeamRun>>();

export function multitaskRequestId(owner: object, parentId: string): string | undefined {
  return runs.get(owner)?.get(parentId)?.token;
}

/** Bind the turn before journal I/O, so a second request cannot relabel its cached team. */
export function claimMultitaskBatch(
  owner: object,
  parentId: string,
  requestId: string,
  digest: string,
): () => void {
  const run = runs.get(owner)?.get(parentId);
  if (!run) return () => {};
  if (run.batch && (run.batch.requestId !== requestId || run.batch.digest !== digest))
    throw invalid(
      "This Multitask turn already owns another assignment batch. Inspect its original request with get_multitask_teams; new assignments require a new turn.",
    );
  const batch = run.batch ?? { requestId, digest };
  run.batch = batch;
  // Only a failure before launch admission may release this claim for correction.
  return () => {
    if (run.batch === batch && !run.launch) run.batch = undefined;
  };
}
const words = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
  "twenty",
];

/** Only imperative count requests, never numbers in the generated task-mode framing. */
export function requestedWorkerCount(prompt: string): number | null {
  const request = prompt.split("--- Amble task mode:")[0];
  const pattern = new RegExp(
    `(?:^|\\b(?:use|create|start|launch|spawn|want|need|into)\\s+)(?:exactly\\s+)?(\\d+|${words.join("|")})\\s+(?:parallel\\s+)?(?:sub[- ]?agents?|agents?|workers?)\\b`,
    "gim",
  );
  const matches = [...request.matchAll(pattern)];
  const match = matches.at(-1);
  if (!match) return null;
  const raw = match[1].toLowerCase();
  const count = /^\d+$/.test(raw) ? Number(raw) : words.indexOf(raw);
  return Number.isSafeInteger(count) && count > 0 ? count : null;
}

function invalid(message: string): Error {
  return new Error(`${AGENT_MULTITASK_DIAGNOSTIC_CODES.DISPATCH_INVALID}: ${message}`);
}

export function assertIndividualCreationAllowed(owner: object, parentId: string): void {
  const run = runs.get(owner)?.get(parentId);
  if (run?.requested != null)
    throw invalid(
      `This Multitask request requires ${run.requested} workers together. Use create_agents with the complete assignment list instead of individual create_agent calls.`,
    );
}

export function beginMultitaskTeam(
  owner: object,
  parentId: string,
  token: string,
  prompt: string,
): void {
  const owned = runs.get(owner) ?? new Map<string, TeamRun>();
  owned.set(parentId, { token, requested: requestedWorkerCount(prompt), launched: new Set() });
  runs.set(owner, owned);
}

export function finishMultitaskTeam(owner: object, parentId: string, token?: string): void {
  const owned = runs.get(owner);
  if (token !== undefined && owned?.get(parentId)?.token !== token) return;
  owned?.delete(parentId);
  if (!owned?.size) runs.delete(owner);
}

/** Capture the turn so a late follow-up acknowledgment cannot satisfy a newer request. */
export function multitaskWorkerRecorder(
  owner: object,
  parentId: string,
): (agentId: string) => void {
  const run = runs.get(owner)?.get(parentId);
  return (agentId) => {
    if (run && runs.get(owner)?.get(parentId) === run) run.launched.add(agentId);
  };
}

/** Reserve every assignment first, then start all of them without completion waits. */
export async function launchMultitaskTeam<T>(input: {
  owner: object;
  parentId: string;
  requested: number;
  workers: readonly T[];
  prepare: (worker: T) => Promise<() => void>;
  start: (worker: T, index: number, assertActive: () => void) => Promise<string>;
  assertActive: () => void;
  admitted?: () => Promise<void>;
  /** Persist all first prompts together after every created worker association is durable. */
  queueCreated?: (workers: Array<{ index: number; agentId: string }>) => Promise<string>;
}): Promise<TeamResult> {
  const run = runs.get(input.owner)?.get(input.parentId);
  if (run?.launch) return run.launch; // Tool retries must never duplicate a running team.
  if (run?.requested != null && run.launched.size > 0)
    throw invalid(
      "This request already reused workers. Follow up with the remaining existing workers instead of creating a duplicate team.",
    );
  if (
    !Number.isSafeInteger(input.requested) ||
    input.requested < 1 ||
    input.workers.length !== input.requested
  )
    throw invalid(
      "Provide exactly one assignment per requested worker in a single create_agents call.",
    );
  if (run?.requested != null && input.requested !== run.requested)
    throw invalid(
      `The user requested ${run.requested} workers; provide all ${run.requested} assignments together.`,
    );
  const launch = async (): Promise<TeamResult> => {
    const releases: Array<() => void> = [];
    const assertActive = () => {
      input.assertActive();
      if (run && runs.get(input.owner)?.get(input.parentId) !== run)
        throw invalid("The Multitask request ended before its team could launch.");
    };
    try {
      // Admission is deliberately sequential: each reservation sees all earlier claims.
      // No sessions start until the entire team fits the owner's configured policy.
      for (const worker of input.workers) {
        assertActive();
        releases.push(await input.prepare(worker));
      }
      assertActive();
      await input.admitted?.();
      assertActive();
      const workers = await Promise.all(
        input.workers.map(async (worker, index) => {
          try {
            assertActive();
            const agentId = await input.start(worker, index, assertActive);
            if (!input.queueCreated) run?.launched.add(agentId);
            return { index, agentId };
          } catch (error) {
            // Provider diagnostics remain with the affected agent; avoid leaking paths/keys.
            return {
              index,
              ...(error instanceof TeamWorkerStartError ? { createdAgentId: error.agentId } : {}),
              error: `${AGENT_MULTITASK_DIAGNOSTIC_CODES.DISPATCH_INVALID}: Worker failed to start. Inspect its conversation or retry this Multitask request.`,
            };
          }
        }),
      );
      const started = workers.filter((worker) => worker.agentId).length;
      if (input.queueCreated) {
        if (started === input.requested) {
          try {
            assertActive();
            const created = workers.map((worker) => ({
              index: worker.index,
              agentId: worker.agentId!,
            }));
            const queueRequestId = await input.queueCreated(created);
            created.forEach((worker) => run?.launched.add(worker.agentId));
            return {
              success: true,
              requested: input.requested,
              started: 0,
              queued: created.length,
              queueRequestId,
              workers: created,
            };
          } catch {
            // Created identities are durable. A failed handoff is inspectable, never a
            // preflight retry which could create replacement sessions or duplicate work.
          }
        }
        return {
          success: false,
          requested: input.requested,
          started: 0,
          queued: 0,
          workers: workers.map((worker) => ({
            index: worker.index,
            createdAgentId: worker.agentId ?? worker.createdAgentId,
            error: `${AGENT_MULTITASK_DIAGNOSTIC_CODES.DISPATCH_INVALID}: Initial assignment queueing did not finish. Inspect the saved team and queue before continuing its existing workers.`,
          })),
        };
      }
      return { success: started === input.requested, requested: input.requested, started, workers };
    } finally {
      for (const release of releases) release();
    }
  };
  const promise = launch();
  if (run) run.launch = promise;
  try {
    return await promise;
  } catch (error) {
    // Preflight failures have created nothing and are safe to correct and retry.
    if (run?.launch === promise) run.launch = undefined;
    throw error;
  }
}
