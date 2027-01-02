import path from "node:path";
import { AGENT_MULTITASK_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import { resolveRequiredProviderModel } from "../mcp-shared.js";

export const WORKER_LIMIT_LABEL = "amble.dispatch.max-workers";
export const OWNERSHIP_LABEL = "amble.dispatch.ownership";

/** Missing configuration means unlimited; preserve a deliberately saved legacy cap. */
export function configuredWorkerLimit(config?: {
  maxWorkers?: number;
  maxConcurrentWorkers?: number | null;
}): number | null {
  return config?.maxConcurrentWorkers !== undefined
    ? config.maxConcurrentWorkers
    : (config?.maxWorkers ?? null);
}

export class DispatchPolicyError extends Error {
  constructor(
    public readonly code: string,
    message: string,
  ) {
    super(`${code}: ${message}`);
    this.name = "DispatchPolicyError";
  }
}
function invalid(message: string): DispatchPolicyError {
  return new DispatchPolicyError(AGENT_MULTITASK_DIAGNOSTIC_CODES.DISPATCH_INVALID, message);
}

interface Worker {
  id: string;
  cwd: string;
  workspaceId?: string;
  lifecycle: string;
  archivedAt?: unknown;
  labels: Record<string, string>;
  pendingPermissions?: { size: number };
  provider?: string;
  config?: { model?: string | null };
}

export function isDispatchActive(worker: Worker): boolean {
  return (
    !worker.archivedAt &&
    (worker.lifecycle === "initializing" ||
      worker.lifecycle === "running" ||
      (worker.pendingPermissions?.size ?? 0) > 0)
  );
}

interface DispatchCaller {
  provider: string;
  config?: { model?: string | null };
  runtimeInfo?: { model?: string | null };
}

/** Explicit pairs win; absent helpers inherit only the caller's known current model. */
export function selectDispatchModel(
  input: string | undefined,
  saved: readonly { provider: string; model: string }[],
  workers: readonly Worker[],
  owner?: object,
  caller?: DispatchCaller,
): string {
  if (input?.includes("/")) {
    resolveRequiredProviderModel(input);
    return input;
  }
  const candidates = input ? saved.filter((ref) => ref.provider === input) : saved;
  if (!candidates.length) {
    if (!saved.length && caller && (input === undefined || input === caller.provider)) {
      const model = caller.runtimeInfo?.model ?? caller.config?.model;
      if (model?.trim() && model.trim() !== "default") {
        const pair = `${caller.provider}/${model}`;
        resolveRequiredProviderModel(pair);
        return pair;
      }
      throw new DispatchPolicyError(
        AGENT_MULTITASK_DIAGNOSTIC_CODES.SAVED_MODEL_UNAVAILABLE,
        "The coordinator's current model is unavailable. Pass an explicit provider/model or configure a helper model.",
      );
    }
    throw new DispatchPolicyError(
      AGENT_MULTITASK_DIAGNOSTIC_CODES.SAVED_MODEL_UNAVAILABLE,
      `No saved helper model for '${input ?? "the coordinator"}'. Pass an explicit provider/model or configure orchestration.`,
    );
  }
  const load = (ref: { provider: string; model: string }) =>
    [...workers, ...(owner ? (reservations.get(owner) ?? []) : [])].filter(
      (worker) =>
        isDispatchActive(worker) &&
        worker.provider === ref.provider &&
        worker.config?.model === ref.model,
    ).length;
  const selected = candidates.reduce((best, candidate) =>
    load(candidate) < load(best) ? candidate : best,
  );
  return `${selected.provider}/${selected.model}`;
}

interface Claim {
  kind: "file" | "worktree" | "process" | "port";
  value: string;
}

function claims(labels: Record<string, string>): Claim[] {
  const raw = labels[OWNERSHIP_LABEL];
  if (raw === undefined) return [];
  if (raw.length > 16000) throw invalid("Dispatch ownership claims are too large");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw invalid("Dispatch ownership must be a JSON array of {kind,value}");
  }
  if (
    !Array.isArray(parsed) ||
    parsed.length > 64 ||
    !parsed.every(
      (claim) =>
        claim &&
        ["file", "worktree", "process", "port"].includes(claim.kind) &&
        typeof claim.value === "string" &&
        claim.value.trim().length > 0 &&
        claim.value.length <= 1000,
    )
  )
    throw invalid("Invalid dispatch ownership claims");
  return parsed.map((claim) => ({ kind: claim.kind, value: claim.value.trim() }));
}

function resource(claim: Claim, cwd: string): string {
  if (claim.kind === "file" || claim.kind === "worktree") {
    const resolved = path.resolve(cwd, claim.value);
    return process.platform === "win32" ? resolved.toLowerCase() : resolved;
  }
  return claim.value;
}
function overlaps(a: Claim, aCwd: string, b: Claim, bCwd: string): boolean {
  const aPath = a.kind === "file" || a.kind === "worktree";
  const bPath = b.kind === "file" || b.kind === "worktree";
  if (aPath !== bPath || (!aPath && a.kind !== b.kind)) return false;
  const left = resource(a, aCwd),
    right = resource(b, bCwd);
  return (
    left === right ||
    (aPath && (left.startsWith(`${right}${path.sep}`) || right.startsWith(`${left}${path.sep}`)))
  );
}

// Shared by MCP sessions for the same manager. Reservations close concurrent-create races.
const reservations = new WeakMap<object, Worker[]>();
export function reserveDispatch(input: {
  owner: object;
  parent: Worker;
  workers: readonly Worker[];
  labels: Record<string, string>;
  cwd: string;
  workspaceId?: string;
  maxWorkers?: number | null;
  providerModel?: string;
}): () => void {
  const pending = reservations.get(input.owner) ?? [];
  const live = [...input.workers.filter(isDispatchActive), ...pending];
  const rawLimit = input.parent.labels?.[WORKER_LIMIT_LABEL];
  const perRunLimit = rawLimit === undefined ? undefined : Number(rawLimit);
  if (perRunLimit !== undefined && (!Number.isSafeInteger(perRunLimit) || perRunLimit < 1))
    throw invalid("Worker limit must be a positive safe integer");
  if (input.maxWorkers != null && (!Number.isSafeInteger(input.maxWorkers) || input.maxWorkers < 1))
    throw invalid("Saved worker limit must be a positive safe integer");
  const limit = Math.min(input.maxWorkers ?? Infinity, perRunLimit ?? Infinity);
  if (
    live.filter((worker) => worker.labels?.["amble.parent-agent-id"] === input.parent.id).length >=
    limit
  )
    throw new DispatchPolicyError(
      AGENT_MULTITASK_DIAGNOSTIC_CODES.DISPATCH_LIMIT_REACHED,
      `Worker limit ${limit} reached; wait for an active worker or reuse an idle worker.`,
    );
  const requested = claims(input.labels);
  for (const worker of live) {
    // Files/worktrees use absolute resources; ports/processes are host-wide claims.
    for (const existing of claims(worker.labels))
      for (const claim of requested) {
        if (overlaps(claim, input.cwd, existing, worker.cwd))
          throw new DispatchPolicyError(
            AGENT_MULTITASK_DIAGNOSTIC_CODES.OWNERSHIP_CONFLICT,
            `Ownership conflict with agent '${worker.id}': ${claim.kind} claim`,
          );
      }
  }
  const reservation: Worker = {
    id: `pending:${input.parent.id}`,
    cwd: input.cwd,
    workspaceId: input.workspaceId,
    lifecycle: "initializing",
    ...(input.providerModel
      ? (() => {
          const ref = resolveRequiredProviderModel(input.providerModel);
          return { provider: ref.provider, config: { model: ref.model } };
        })()
      : {}),
    labels: { ...input.labels, "amble.parent-agent-id": input.parent.id },
  };
  pending.push(reservation);
  reservations.set(input.owner, pending);
  return () => {
    const index = pending.indexOf(reservation);
    if (index !== -1) pending.splice(index, 1);
    if (!pending.length) reservations.delete(input.owner);
  };
}
