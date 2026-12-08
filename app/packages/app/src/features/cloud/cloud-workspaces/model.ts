import type {
  CloudComputer,
  CloudEnvironment,
  CloudGithubInstallation,
  CloudWorkspaceBridgeRequest,
  CloudWorkspaceCatalog,
  CloudWorkspaceCreate,
  CloudWorkspaceList,
} from "@getpaseo/protocol/cloud-workspaces";
import type { HostDirectoryOffer } from "@getpaseo/protocol/host-directory";
import type { OwnerInvitation } from "@getpaseo/protocol/remote-access";
import { CloudWorkspaceCreateSchema } from "@getpaseo/protocol/cloud-workspaces";
import type { CloudWorkspacesClient } from "./client";
import { cloudErrorCode, type CloudClientCode } from "./errors";
import {
  cloudBudgetCents,
  cloudCreateInput,
  cloudDraftErrors,
  newCloudCreateDraft,
  type CloudCreateDraft,
} from "./draft";
import { defaultCloudCreate } from "./defaults";
import { cloudComputersWithoutStorage } from "./deleted-storage";

export interface CloudCreateReview {
  input: CloudWorkspaceCreate;
  draftRevision: number;
  pricing: string;
  summary: string;
}

/** Default provisioning for the one-switch control; it never reuses a draft. */
export interface CloudDefaultReview extends CloudCreateReview {
  draft: CloudCreateDraft;
}

/** One explicit wake request: start a stopped computer, then connect when it is ready. */
export type CloudWakeState =
  | { phase: "starting"; computerId: string }
  | { phase: "connecting"; computerId: string }
  | { phase: "timeout"; computerId: string }
  | { phase: "failed"; computerId: string; error: CloudClientCode };

const WAKE_TIMEOUT_MS = 10 * 60 * 1000;
const GITHUB_POLL_MS = 3000;
const GITHUB_MAX_POLLS = 100;
const DELETE_COOLDOWN_MS = 10_000;

/**
 * Background checks of a computer or operation whose result is unknown.
 *
 * Follows two well-known patterns, written fresh here: Kubernetes controller-runtime's
 * rate-limited requeue (Apache-2.0: an item that is not settled is retried later with a growing
 * delay, and the delay resets once it settles) and the "equal jitter" backoff from the AWS
 * Architecture Blog (half the ceiling is fixed, half is random, so retries from many clients do
 * not line up). Delays are 2s, 4s, 8s, 16s, then 30s, each between half and all of that ceiling,
 * for at most 8 checks. After that Amble stops and offers one plain Retry.
 */
const AUTO_CHECK_BASE_MS = 2_000;
const AUTO_CHECK_MAX_MS = 30_000;
const AUTO_CHECK_ATTEMPTS = 8;

export interface CloudAutoCheckOptions {
  baseMs?: number;
  maxMs?: number;
  /** 0 turns background checks off; the state then goes straight to "exhausted". */
  attempts?: number;
  /** A number in [0, 1); tests pass a fixed value. */
  random?(): number;
}

/** idle: nothing to check. scheduled: the next check is waiting. checking: one is running. */
export interface CloudAutoCheckState {
  phase: "idle" | "scheduled" | "checking" | "exhausted";
  attempt: number;
}

/** Delay before check number `attempt` (0-based), with equal jitter. Pure so tests can pin it. */
export function cloudAutoCheckDelayMs(
  attempt: number,
  random: number,
  baseMs = AUTO_CHECK_BASE_MS,
  maxMs = AUTO_CHECK_MAX_MS,
): number {
  const ceiling = Math.min(maxMs, baseMs * 2 ** attempt);
  return Math.round(ceiling / 2 + random * (ceiling / 2));
}

/** States that say whether a disk exists. Any other state may be between creating and removing one. */
const SETTLED_STATUSES: ReadonlySet<CloudComputer["status"]> = new Set([
  "deleted",
  "running",
  "stopped",
]);

/** A storage delete that is done. Its computer leaves the list, so the list cannot say so. */
export interface CloudStorageNotice {
  kind: "storage-deleted" | "storage-already-deleted";
  name: string;
}

export interface CloudComputersState {
  phase: "unconfigured" | "loading" | "ready" | "error";
  catalog: CloudWorkspaceCatalog | null;
  data: CloudWorkspaceList | null;
  environments: CloudEnvironment[];
  /** GitHub accounts and organizations connected so cloud computers can read their repositories. */
  github: CloudGithubInstallation[];
  /** True from opening GitHub's install page until the new connection appears or the wait ends. */
  githubWaiting: boolean;
  error: CloudClientCode | null;
  /** Deleted computers with no storage left. There is nothing to do with them, so they are hidden. */
  storageGone: string[];
  notice: CloudStorageNotice | null;
  busy: CloudWorkspaceBridgeRequest["action"] | "connect" | "review" | null;
  /** A confirmation is waiting for a running check or an unrecovered result to finish first. */
  queuedReview: boolean;
  busyComputerId: string | null;
  unknown: CloudWorkspaceBridgeRequest | null;
  /** True while a delete runs and for a short cooldown after, so repeated taps cannot stack deletes. */
  deleteLocked: boolean;
  /** Progress of the automatic checks on an unknown computer or operation result. */
  autoCheck: CloudAutoCheckState;
  wake: CloudWakeState | null;
  createOpen: boolean;
  draft: CloudCreateDraft;
  draftRevision: number;
  draftKey: number;
  showValidation: boolean;
  budgetText: string;
  budgetEdited: boolean;
}

/** The computers worth showing: every one except a deleted one with nothing left to delete. */
export function cloudListedComputers(
  state: Pick<CloudComputersState, "data" | "storageGone">,
): CloudComputer[] {
  const gone = new Set(state.storageGone);
  return state.data?.computers.filter((item) => !gone.has(item.id)) ?? [];
}

export function formatCloudMoney(cents: number): string {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 4,
  }).format(cents / 100);
}

function refreshFailure(replies: readonly PromiseSettledResult<unknown>[]): unknown {
  for (const reply of replies) {
    if (reply.status === "rejected") return reply.reason;
  }
  return null;
}

/**
 * Why a computer cannot be created from `state`, or null. Components must call this with the
 * state they render, not the model's own `createDisabledReason()`: that reads the model's
 * internal state, so the React Compiler sees only the stable `model` object, caches the first
 * answer (usually "refresh availability" while loading) and never recomputes it.
 */
export function cloudCreateDisabledReason(
  state: CloudComputersState,
  draft: CloudCreateDraft = state.draft,
): string | null {
  if (state.phase !== "ready" || !state.catalog || !state.data)
    return "Refresh cloud availability before creating a computer";
  if (!state.catalog.available) return "Cloud computer provisioning is unavailable";
  if (state.unknown) return "Recover the previous operation result before creating a computer";
  if (
    state.data.computers.filter((item) => item.status !== "deleted").length >=
    state.catalog.maxComputers
  )
    return "The account's cloud computer limit was reached";
  if (state.data.usage.budgetCents === null)
    return "Set a monthly spending limit before creating a computer";
  if (state.catalog.storageMonthlyCentsPerGiB === null) return "Storage pricing is unavailable";
  if (
    draft.size &&
    state.catalog.sizes.find((item) => item.id === draft.size?.id)?.computeHourlyCents == null
  )
    return "Pricing for the selected computer size is unavailable";
  return null;
}

/** The same check for the one-switch default; see {@link cloudCreateDisabledReason}. */
export function cloudDefaultCreateDisabledReason(state: CloudComputersState): string | null {
  if (!state.catalog) return cloudCreateDisabledReason(state);
  const candidate = defaultCloudCreate(state.catalog);
  if (!candidate) return "Cloud region or size details are unavailable";
  return cloudCreateDisabledReason(state, candidate.draft);
}

function initialBudget(state: CloudComputersState, data: CloudWorkspaceList | null) {
  if (state.data || state.budgetEdited || data?.usage.budgetCents == null) return {};
  return { budgetText: (data.usage.budgetCents / 100).toFixed(2) };
}

function priceFingerprint(
  catalog: CloudWorkspaceCatalog,
  data: CloudWorkspaceList,
  draft: CloudCreateDraft,
): string {
  return JSON.stringify([
    catalog.available,
    catalog.provider,
    catalog.regions.find((item) => item.id === draft.region?.id),
    catalog.sizes.find((item) => item.id === draft.size?.id),
    catalog.storageMonthlyCentsPerGiB,
    catalog.minStorageGiB ?? 1,
    catalog.maxStorageGiB,
    catalog.maxComputers,
    data.usage.budgetCents,
  ]);
}

/** Plain TypeScript owner of drafts, serial submission and stale-response fencing. */
export function openCloudComputersModel(options: {
  client: CloudWorkspacesClient | null;
  requestId(): string;
  wakeTimeoutMs?: number;
  /** How often to look for a finished GitHub install. */
  githubPollMs?: number;
  /** How long deleting stays locked after a delete finishes. */
  deleteCooldownMs?: number;
  autoCheck?: CloudAutoCheckOptions;
  /** How long a confirmation waits for a running check before it gives up. Default 60 s. */
  reviewWaitMs?: number;
}) {
  const reviewWaitMs = options.reviewWaitMs ?? 60_000;
  // Reads the live value, so a check made before an await is not narrowed by the compiler.
  const isReviewing = () => state.busy === "review";
  let state: CloudComputersState = {
    phase: options.client ? "loading" : "unconfigured",
    catalog: null,
    data: null,
    environments: [],
    github: [],
    githubWaiting: false,
    error: null,
    storageGone: [],
    notice: null,
    busy: null,
    queuedReview: false,
    busyComputerId: null,
    unknown: null,
    deleteLocked: false,
    autoCheck: { phase: "idle", attempt: 0 },
    wake: null,
    createOpen: false,
    draft: newCloudCreateDraft(),
    draftRevision: 0,
    draftKey: 0,
    showValidation: false,
    budgetText: "",
    budgetEdited: false,
  };
  const listeners = new Set<() => void>();
  let active = false;
  let lifetime = 0;
  let readRevision = 0;
  let readController: AbortController | null = null;
  let acting = false;
  let retired = false;
  let wakeSession: {
    computerId: string;
    startedAt: number;
    admit: (offer: HostDirectoryOffer) => Promise<void>;
    pairInvitation?: (invitation: OwnerInvitation) => Promise<void>;
  } | null = null;
  // The one-switch control creates and then starts a computer. Provisioning is
  // deliberately two requests, so keep the start intent until the provider record
  // reaches a state that the start operation accepts.
  let enableIntent: {
    computerId: string;
    startedAt: number;
    startRequested: boolean;
  } | null = null;
  const wakeTimeoutMs = options.wakeTimeoutMs ?? WAKE_TIMEOUT_MS;
  const githubPollMs = options.githubPollMs ?? GITHUB_POLL_MS;
  const deleteCooldownMs = options.deleteCooldownMs ?? DELETE_COOLDOWN_MS;
  let deleteTimer: ReturnType<typeof setTimeout> | null = null;
  /** Computers whose storage the service has confirmed is gone. */
  const purged = new Set<string>();
  /**
   * Accepted storage deletes that have not finished yet. A computer that was already deleted reads
   * "deleted" even when the service rejected the delete, so for it only the totals are proof.
   */
  const purging = new Map<string, { name: string; wasDeleted: boolean }>();
  const autoBaseMs = options.autoCheck?.baseMs ?? AUTO_CHECK_BASE_MS;
  const autoMaxMs = options.autoCheck?.maxMs ?? AUTO_CHECK_MAX_MS;
  const autoMaxAttempts = options.autoCheck?.attempts ?? AUTO_CHECK_ATTEMPTS;
  const autoRandom = options.autoCheck?.random ?? Math.random;
  let autoTimer: ReturnType<typeof setTimeout> | null = null;
  let autoAttempts = 0;
  let githubTimer: ReturnType<typeof setTimeout> | null = null;
  function stopGithubWait() {
    if (githubTimer) clearTimeout(githubTimer);
    githubTimer = null;
    if (state.githubWaiting) publish({ githubWaiting: false });
  }
  /** Looks for a new connection while the person finishes on GitHub, then stops by itself. */
  function startGithubWait() {
    if (githubTimer) clearTimeout(githubTimer);
    const baseline = new Set(state.github.map((item) => item.installationId));
    const generation = lifetime;
    let polls = 0;
    const tick = async () => {
      githubTimer = null;
      if (retired || lifetime !== generation || !state.githubWaiting) return;
      if (!active || !options.client) {
        publish({ githubWaiting: false });
        return;
      }
      polls++;
      try {
        const list = await options.client.request({ action: "github" });
        if (retired || lifetime !== generation || !state.githubWaiting) return;
        publish({ github: list.installations });
        if (list.installations.some((item) => !baseline.has(item.installationId))) {
          publish({ githubWaiting: false });
          return;
        }
      } catch {
        // The person may still be on GitHub; keep waiting until the limit.
      }
      if (polls >= GITHUB_MAX_POLLS) {
        publish({ githubWaiting: false });
        return;
      }
      githubTimer = setTimeout(() => void tick(), githubPollMs);
    };
    githubTimer = setTimeout(() => void tick(), githubPollMs);
  }
  const publish = (patch: Partial<CloudComputersState>) => {
    state = { ...state, ...patch };
    listeners.forEach((listener) => listener());
  };
  const retireRead = () => {
    readRevision++;
    readController?.abort();
    readController = null;
  };

  function clearAutoTimer() {
    if (autoTimer) clearTimeout(autoTimer);
    autoTimer = null;
  }
  /** A computer the service has not settled: its status is unknown, or a stop is still finishing. */
  function isUnsettled(item: CloudComputer): boolean {
    return item.status === "unknown" || item.status === "stopping";
  }
  /** Something is unsettled: an operation whose result is unknown, or an unsettled computer. */
  function needsAutoCheck(): boolean {
    return !!state.unknown || !!state.data?.computers.some(isUnsettled);
  }
  /**
   * Decide whether to schedule, keep or stop the background check. Called after every read, every
   * mutation and every review, so it needs no loop of its own. It never runs while another
   * operation is in flight, and it stops when the model is hidden, detached or retired.
   */
  function evaluateAutoCheck() {
    if (retired || !active || !options.client) {
      clearAutoTimer();
      return;
    }
    if (!needsAutoCheck()) {
      clearAutoTimer();
      autoAttempts = 0;
      if (state.autoCheck.phase !== "idle") publish({ autoCheck: { phase: "idle", attempt: 0 } });
      return;
    }
    if (autoTimer || acting || state.busy) return;
    if (autoAttempts >= autoMaxAttempts) {
      if (state.autoCheck.phase !== "exhausted")
        publish({ autoCheck: { phase: "exhausted", attempt: autoAttempts } });
      return;
    }
    const generation = lifetime;
    publish({ autoCheck: { phase: "scheduled", attempt: autoAttempts } });
    autoTimer = setTimeout(
      () => {
        autoTimer = null;
        void runAutoCheck(generation);
      },
      cloudAutoCheckDelayMs(autoAttempts, autoRandom(), autoBaseMs, autoMaxMs),
    );
  }
  async function runAutoCheck(generation: number) {
    if (retired || !active || lifetime !== generation || acting || state.busy) {
      evaluateAutoCheck();
      return;
    }
    autoAttempts++;
    publish({ autoCheck: { phase: "checking", attempt: autoAttempts } });
    // An unknown operation result is recovered with its own retained request id, so a
    // destructive request is never replayed under a new one. Checking a computer is a read.
    if (state.unknown) {
      await mutate(state.unknown, true, true);
      return;
    }
    const target = state.data?.computers.find(isUnsettled);
    if (!target) {
      evaluateAutoCheck();
      return;
    }
    await mutate(
      {
        action: "reconcile",
        id: target.id,
        requestId: options.requestId(),
        input: { expectedRevision: target.revision },
      },
      false,
      true,
    );
  }

  /** Works out, from a fresh list, which deleted computers have no storage left. */
  function resolveStorage(
    data: CloudWorkspaceList,
  ): Pick<CloudComputersState, "storageGone"> & { notice?: CloudStorageNotice } {
    let notice: CloudStorageNotice | undefined;
    const byTotals = new Set(cloudComputersWithoutStorage(data));
    for (const computer of data.computers) {
      const pending = purging.get(computer.id);
      if (!pending || !SETTLED_STATUSES.has(computer.status)) continue;
      purging.delete(computer.id);
      if (computer.status !== "deleted") continue;
      // A live computer becomes "deleted" in a storage delete only after its disk is gone.
      if (!pending.wasDeleted) purged.add(computer.id);
      else if (!byTotals.has(computer.id)) continue;
      notice = { kind: "storage-deleted", name: pending.name };
    }
    // While another computer is changing state the totals prove less, so earlier answers are kept.
    const settled = data.computers.every((item) => SETTLED_STATUSES.has(item.status));
    const gone = new Set([...(settled ? [] : state.storageGone), ...byTotals, ...purged]);
    return {
      storageGone: data.computers
        .filter((item) => item.status === "deleted" && gone.has(item.id))
        .map((item) => item.id),
      ...(notice ? { notice } : {}),
    };
  }

  /** A computer that has left the list takes its wake request with it. */
  function dropGoneWake() {
    if (!state.wake || !state.storageGone.includes(state.wake.computerId)) return;
    wakeSession = null;
    publish({ wake: null });
  }

  async function refresh(): Promise<void> {
    if (!options.client || !active || retired) return;
    retireRead();
    const revision = readRevision;
    const generation = lifetime;
    const controller = new AbortController();
    readController = controller;
    publish({ phase: "loading" });
    const replies = await Promise.allSettled([
      options.client.request({ action: "catalog" }, controller.signal),
      options.client.request({ action: "list" }, controller.signal),
      options.client.request({ action: "environments" }, controller.signal),
      options.client.request({ action: "github" }, controller.signal),
    ]);
    if (!active || retired || lifetime !== generation || revision !== readRevision) return;
    readController = null;
    const [catalog, list, environments, github] = replies;
    const failed = refreshFailure([catalog, list]);
    const error = failed ? cloudErrorCode(failed) : null;
    // Revoked accounts may not keep an earlier account's cached computers visible.
    if (
      error === "CLOUD_AUTH_REQUIRED" ||
      error === "CLOUD_ACCESS_DENIED" ||
      error === "CLOUD_SESSION_CHANGED"
    ) {
      publish({ phase: "error", catalog: null, data: null, storageGone: [], notice: null, error });
      if (wakeSession) failWake(error);
      return;
    }
    const data = list.status === "fulfilled" ? list.value : state.data;
    publish({
      phase: failed ? "error" : "ready",
      error,
      catalog: catalog.status === "fulfilled" ? catalog.value : state.catalog,
      data,
      environments:
        environments.status === "fulfilled" ? environments.value.environments : state.environments,
      // A control service without GitHub configured just leaves the section empty.
      github: github.status === "fulfilled" ? github.value.installations : state.github,
      ...(list.status === "fulfilled" ? resolveStorage(list.value) : {}),
      ...initialBudget(state, data),
    });
    dropGoneWake();
    advanceWake();
    advanceEnable();
    evaluateAutoCheck();
  }

  /**
   * Finish the second half of the switch's create-then-start request. A create
   * reply is not a running computer, and the control service accepts a start only
   * from `stopped`; wait through `creating`/`starting` without duplicating either
   * request.
   */
  function advanceEnable() {
    const intent = enableIntent;
    if (!intent || retired || acting) return;
    if (Date.now() - intent.startedAt >= wakeTimeoutMs) {
      enableIntent = null;
      publish({ error: "CLOUD_UNAVAILABLE" });
      return;
    }
    const computer = state.data?.computers.find((item) => item.id === intent.computerId);
    if (!computer) return;
    if (computer.status === "running") {
      enableIntent = null;
      return;
    }
    if (computer.status === "stopped") {
      if (intent.startRequested) return;
      intent.startRequested = true;
      void mutate({
        action: "start",
        id: computer.id,
        requestId: options.requestId(),
        input: { expectedRevision: computer.revision },
      });
      return;
    }
    if (["failed", "deleted", "unknown"].includes(computer.status)) {
      enableIntent = null;
    }
  }

  function failWake(error: CloudClientCode) {
    const session = wakeSession;
    wakeSession = null;
    if (retired || !session) return;
    publish({ wake: { phase: "failed", computerId: session.computerId, error }, error });
  }

  function advanceWake() {
    const session = wakeSession;
    const wake = state.wake;
    if (!session || !wake || acting) return;
    if (wake.phase === "failed" || wake.phase === "timeout") return;
    if (Date.now() - session.startedAt >= wakeTimeoutMs) {
      wakeSession = null;
      publish({ wake: { phase: "timeout", computerId: session.computerId } });
      return;
    }
    const computer = state.data?.computers.find((item) => item.id === session.computerId);
    if (!computer) return;
    if (computer.status === "failed" || computer.status === "deleted") {
      failWake("CLOUD_UNAVAILABLE");
      return;
    }
    if (computer.status !== "running" || !computer.connectionReady) return;
    if (wake.phase === "connecting") return;
    publish({ wake: { phase: "connecting", computerId: computer.id } });
    void finishWakeConnection(computer, session);
  }

  async function finishWakeConnection(
    computer: CloudComputer,
    session: NonNullable<typeof wakeSession>,
  ) {
    const result = await connection(computer, session.admit, session.pairInvitation);
    if (retired) return;
    if (result) {
      wakeSession = null;
      publish({ wake: null });
      return;
    }
    failWake(state.error ?? "CLOUD_UNAVAILABLE");
  }

  /** Resolves true once nothing is running, or false after `timeoutMs`. Also ends when retired. */
  function whenIdle(timeoutMs: number): Promise<boolean> {
    const idle = () => retired || (!acting && !state.busy);
    if (idle()) return Promise.resolve(true);
    return new Promise((resolve) => {
      const stopTimer = () => clearTimeout(timer);
      const finish = (value: boolean) => {
        stopTimer();
        listeners.delete(check);
        resolve(value);
      };
      const check = () => {
        if (idle()) finish(true);
      };
      const timer = setTimeout(() => finish(false), timeoutMs);
      listeners.add(check);
    });
  }

  /** The usual mutation guard, and not while another operation runs (a review dialog is fine). */
  function githubBlocked(): boolean {
    return mutationBlocked(false) || (state.busy !== null && state.busy !== "review");
  }
  function mutationBlocked(recover: boolean): boolean {
    return (
      acting ||
      retired ||
      !active ||
      state.error === "WEB_ACCESS_UNAVAILABLE" ||
      !!(state.unknown && !recover)
    );
  }

  function trackStorageDelete(request: CloudWorkspaceBridgeRequest, result: object) {
    if (request.action !== "delete" || !("computer" in result)) return;
    const { id, name } = result.computer as CloudComputer;
    if (!request.input.deleteStorage) {
      purging.delete(id);
      return;
    }
    // The list still holds the computer as it was before this reply. An unknown one counts as deleted.
    const before = state.data?.computers.find((item) => item.id === id);
    purging.set(id, { name, wasDeleted: !before || before.status === "deleted" });
  }

  /** The computer whose storage delete was refused because it had nothing left to delete. */
  function refusedPurge(request: CloudWorkspaceBridgeRequest): CloudComputer | null {
    if (request.action !== "delete" || !request.input.deleteStorage || state.phase !== "ready")
      return null;
    const current = state.data?.computers.find((item) => item.id === request.id);
    // The service refuses a deleted record at its current revision only when it holds no disk.
    return current?.status === "deleted" && current.revision === request.input.expectedRevision
      ? current
      : null;
  }

  /** The service refused because the computer is not what was reviewed, so read it again. */
  async function resolveConflict(
    request: CloudWorkspaceBridgeRequest,
    recover: boolean,
    quiet: boolean,
  ) {
    const generation = lifetime;
    // The service finds an admitted request before it checks revisions, so it will not run a refused
    // one. Its own pending-operation fence still guards anything unfinished.
    if (recover && "id" in request) publish({ unknown: null });
    await refresh();
    if (retired || generation !== lifetime) return;
    const gone = refusedPurge(request);
    if (gone) {
      purged.add(gone.id);
      publish({
        storageGone: [...new Set([...state.storageGone, gone.id])],
        notice: { kind: "storage-already-deleted", name: gone.name },
      });
      return;
    }
    // A failed reread keeps its own error.
    if (!quiet && !state.error) publish({ error: "CLOUD_CONFLICT" });
  }

  /**
   * Permission may have changed after dispatch. Retain the same operation key for recovery
   * instead of risking a duplicate after re-enabling access.
   */
  function publishFailure(
    request: CloudWorkspaceBridgeRequest,
    code: CloudClientCode,
    quiet: boolean,
  ) {
    publish({
      ...(quiet ? {} : { error: code }),
      ...(code === "CLOUD_RESULT_UNKNOWN" || code === "WEB_ACCESS_UNAVAILABLE"
        ? { unknown: request }
        : {}),
    });
  }

  /**
   * `quiet` is for background checks: a failed check keeps the retained unknown result and the
   * visible status, but does not replace them with an error the person did not cause.
   */
  async function mutate<T extends CloudWorkspaceBridgeRequest>(
    request: T,
    recover = false,
    quiet = false,
  ) {
    if (!options.client || mutationBlocked(recover)) return null;
    acting = true;
    retireRead();
    const generation = lifetime;
    publish({
      busy: request.action,
      busyComputerId: "id" in request ? request.id : null,
      ...(quiet ? {} : { error: null, notice: null }),
    });
    try {
      const result = await options.client.request(request);
      if (retired || generation !== lifetime) return null;
      publish({ unknown: null });
      trackStorageDelete(request, result);
      if ("computer" in result && state.data) {
        const computers = state.data.computers.filter((item) => item.id !== result.computer.id);
        computers.push(result.computer);
        publish({ data: { ...state.data, computers } });
      }
      if (request.action !== "connection") await refresh();
      return result;
    } catch (error) {
      if (retired || generation !== lifetime) return null;
      const code = cloudErrorCode(error);
      if (code === "CLOUD_CONFLICT") {
        await resolveConflict(request, recover, quiet);
        return null;
      }
      publishFailure(request, code, quiet);
      return null;
    } finally {
      acting = false;
      if (!retired && generation === lifetime) {
        publish({ busy: null, busyComputerId: null });
        evaluateAutoCheck();
      }
    }
  }

  /**
   * One delete at a time: a second tap while one runs, or for a short cooldown after, is ignored
   * rather than queued. A delete refused for a stale revision does not start the lock.
   */
  async function deleteComputer(computer: CloudComputer, deleteStorage: boolean) {
    if (state.deleteLocked || acting || retired) return;
    const current = state.data?.computers.find((item) => item.id === computer.id);
    if (!current || current.revision !== computer.revision) {
      publish({ error: "CLOUD_CONFLICT" });
      return;
    }
    publish({ deleteLocked: true });
    try {
      await mutate({
        action: "delete",
        id: computer.id,
        requestId: options.requestId(),
        input: { expectedRevision: computer.revision, confirmDelete: true, deleteStorage },
      });
    } finally {
      if (deleteTimer) clearTimeout(deleteTimer);
      deleteTimer = setTimeout(() => {
        deleteTimer = null;
        if (!retired) publish({ deleteLocked: false });
      }, deleteCooldownMs);
    }
  }

  function createDisabledReason(draft: CloudCreateDraft = state.draft): string | null {
    return cloudCreateDisabledReason(state, draft);
  }

  function defaultCreateDisabledReason(): string | null {
    return cloudDefaultCreateDisabledReason(state);
  }

  /** Review the one-switch default without writing or changing the visible draft. */
  function reviewDefaultCreate(): CloudDefaultReview | null {
    if (!state.catalog || !state.data || defaultCreateDisabledReason()) return null;
    const candidate = defaultCloudCreate(state.catalog);
    if (!candidate) return null;
    const size = state.catalog.sizes.find((item) => item.id === candidate.draft.size?.id);
    if (!size || size.computeHourlyCents === null) return null;
    return {
      ...candidate,
      draftRevision: state.draftRevision,
      pricing: priceFingerprint(state.catalog, state.data, candidate.draft),
      summary: `${candidate.input.name}\n${state.catalog.provider} · ${candidate.draft.region!.label} · ${candidate.draft.size!.label}\n${formatCloudMoney(size.computeHourlyCents)} per running hour\n${candidate.input.storageGiB} GiB persistent storage: ${formatCloudMoney(state.catalog.storageMonthlyCentsPerGiB! * candidate.input.storageGiB)} per month, including while stopped\nAccount monthly spending limit: ${formatCloudMoney(state.data.usage.budgetCents!)}`,
    };
  }

  async function createDefault(review: CloudDefaultReview) {
    if (!state.catalog || !state.data || createDisabledReason(review.draft)) {
      publish({ error: "CLOUD_CONFLICT" });
      return null;
    }
    if (review.pricing !== priceFingerprint(state.catalog, state.data, review.draft)) {
      publish({ error: "CLOUD_CONFLICT" });
      return null;
    }
    const result = await mutate({
      action: "create",
      input: review.input,
      requestId: options.requestId(),
    });
    return result?.computer ?? null;
  }

  /**
   * Turn the switch on when there is no computer: create the reviewed default,
   * then start it as soon as provisioning reports `stopped`.
   */
  async function enableDefault(review: CloudDefaultReview) {
    const computer = await createDefault(review);
    if (!computer) return null;
    enableIntent = { computerId: computer.id, startedAt: Date.now(), startRequested: false };
    advanceEnable();
    return computer;
  }

  async function connection(
    computer: CloudComputer,
    admit: (offer: HostDirectoryOffer) => Promise<void>,
    pairInvitation?: (invitation: OwnerInvitation) => Promise<void>,
  ) {
    if (!computer.connectionReady || computer.status !== "running") return null;
    const generation = lifetime;
    const result = await mutate({
      action: "connection",
      id: computer.id,
      requestId: options.requestId(),
      input: { expectedRevision: computer.revision },
    });
    if (
      !result ||
      (!("offer" in result) && !("invitation" in result)) ||
      retired ||
      generation !== lifetime ||
      acting
    )
      return null;
    if (Date.parse(result.expiresAt) <= Date.now()) {
      publish({ error: "CLOUD_CONFLICT" });
      return null;
    }
    acting = true;
    publish({ busy: "connect", busyComputerId: computer.id });
    try {
      if ("offer" in result) await admit(result.offer);
      else if (pairInvitation) await pairInvitation(result.invitation);
      else throw new Error("CLOUD_UNAVAILABLE");
      return result;
    } catch {
      if (!retired && generation === lifetime) publish({ error: "CLOUD_UNAVAILABLE" });
      return null;
    } finally {
      acting = false;
      if (!retired && generation === lifetime) publish({ busy: null, busyComputerId: null });
    }
  }

  async function startAndConnect(
    computer: CloudComputer,
    admit: (offer: HostDirectoryOffer) => Promise<void>,
    pairInvitation?: (invitation: OwnerInvitation) => Promise<void>,
  ) {
    if (!options.client || retired || !active || wakeSession || state.busy || state.unknown) {
      return null;
    }
    const current = state.data?.computers.find((item) => item.id === computer.id);
    if (!current || current.revision !== computer.revision) {
      publish({ error: "CLOUD_CONFLICT" });
      return null;
    }
    if (current.status === "running") {
      if (current.connectionReady) return connection(current, admit, pairInvitation);
      publish({ wake: { phase: "failed", computerId: current.id, error: "CLOUD_CONFLICT" } });
      return null;
    }
    if (current.status !== "stopped") {
      publish({ wake: { phase: "failed", computerId: current.id, error: "CLOUD_CONFLICT" } });
      return null;
    }
    wakeSession = { computerId: current.id, startedAt: Date.now(), admit, pairInvitation };
    publish({ wake: { phase: "starting", computerId: current.id }, error: null });
    const result = await mutate({
      action: "start",
      id: current.id,
      requestId: options.requestId(),
      input: { expectedRevision: current.revision },
    });
    if (!result) {
      if (!retired) failWake(state.error ?? "CLOUD_UNAVAILABLE");
      return null;
    }
    advanceWake();
    return result;
  }

  return {
    getState: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setActive(value: boolean) {
      if (retired || active === value) return;
      active = value;
      if (value) void refresh();
      else {
        retireRead();
        clearAutoTimer();
      }
    },
    detach() {
      clearAutoTimer();
      active = false;
      wakeSession = null;
      enableIntent = null;
      lifetime++;
      retireRead();
    },
    /** Account retirement is permanent, unlike ordinary hide/show. */
    retire() {
      retired = true;
      clearAutoTimer();
      if (deleteTimer) clearTimeout(deleteTimer);
      deleteTimer = null;
      active = false;
      wakeSession = null;
      enableIntent = null;
      lifetime++;
      retireRead();
      if (githubTimer) clearTimeout(githubTimer);
      githubTimer = null;
      purged.clear();
      purging.clear();
      publish({
        storageGone: [],
        notice: null,
        data: null,
        catalog: null,
        busy: null,
        unknown: null,
        wake: null,
        githubWaiting: false,
        autoCheck: { phase: "idle", attempt: 0 },
      });
    },
    refresh,
    /** Start the background checks over after they gave up. */
    retryAutoCheck() {
      if (retired) return;
      autoAttempts = 0;
      clearAutoTimer();
      publish({ autoCheck: { phase: "idle", attempt: 0 } });
      evaluateAutoCheck();
    },
    async withReview(review: () => Promise<void>) {
      if (retired || state.busy === "review" || state.queuedReview) return;
      // A background check or another change is running: wait for it, in view, instead of
      // dropping the press. The press never overlaps it.
      if (acting || state.busy) {
        publish({ queuedReview: true });
        const idle = await whenIdle(reviewWaitMs);
        if (retired) return;
        publish({ queuedReview: false });
        if (!idle) {
          publish({ error: "CLOUD_CONFLICT" });
          return;
        }
        if (isReviewing()) return;
      }
      // An unrecovered result is recovered first, under its own request id, so the new request
      // never races a change that may already have happened.
      if (state.unknown) {
        await mutate(state.unknown, true);
        if (retired || state.unknown) return;
      }
      publish({ busy: "review" });
      try {
        await review();
      } catch {
        if (!retired) publish({ error: "CLOUD_UNAVAILABLE" });
      } finally {
        if (!retired && isReviewing()) publish({ busy: null });
        evaluateAutoCheck();
      }
    },
    setCreateOpen(createOpen: boolean) {
      publish({ createOpen });
    },
    edit<K extends keyof CloudCreateDraft>(key: K, value: CloudCreateDraft[K]) {
      if (acting || retired) return;
      publish({ draft: { ...state.draft, [key]: value }, draftRevision: state.draftRevision + 1 });
    },
    editBudget(budgetText: string) {
      if (acting || retired) return;
      publish({ budgetText, budgetEdited: true });
    },
    createDisabledReason,
    reviewCreate(): CloudCreateReview | null {
      publish({ showValidation: true });
      if (acting || createDisabledReason() || !state.catalog || !state.data) return null;
      if (
        Object.keys(
          cloudDraftErrors(
            state.draft,
            state.catalog.maxStorageGiB,
            state.catalog.minStorageGiB ?? 1,
          ),
        ).length
      )
        return null;
      if (
        !state.catalog.regions.some((item) => item.id === state.draft.region?.id) ||
        !state.catalog.sizes.some((item) => item.id === state.draft.size?.id)
      ) {
        publish({ error: "CLOUD_REQUEST_INVALID" });
        return null;
      }
      const input = CloudWorkspaceCreateSchema.safeParse(cloudCreateInput(state.draft));
      if (!input.success) {
        publish({ error: "CLOUD_REQUEST_INVALID" });
        return null;
      }
      const size = state.catalog.sizes.find((item) => item.id === input.data.sizeId)!;
      return {
        input: input.data,
        draftRevision: state.draftRevision,
        pricing: priceFingerprint(state.catalog, state.data, state.draft),
        summary: `${input.data.name}\n${state.catalog.provider} \u00b7 ${state.draft.region!.label} \u00b7 ${state.draft.size!.label}\n${formatCloudMoney(size.computeHourlyCents!)} per running hour\n${input.data.storageGiB} GiB persistent storage: ${formatCloudMoney(state.catalog.storageMonthlyCentsPerGiB! * input.data.storageGiB)} per month, including while stopped\nAccount monthly spending limit: ${formatCloudMoney(state.data.usage.budgetCents!)}\n${Object.keys(input.data.variables ?? {}).length} environment variable${Object.keys(input.data.variables ?? {}).length === 1 ? "" : "s"}\n${Object.keys(input.data.secrets ?? {}).length} secret${Object.keys(input.data.secrets ?? {}).length === 1 ? "" : "s"}\n${state.draft.source === "git" ? "The selected project will be imported and may run code in this cloud computer." : "Creates an empty project on this cloud computer."}`,
      };
    },
    async create(review: CloudCreateReview) {
      if (
        review.draftRevision !== state.draftRevision ||
        !state.catalog ||
        !state.data ||
        createDisabledReason() ||
        review.pricing !== priceFingerprint(state.catalog, state.data, state.draft)
      ) {
        publish({ error: "CLOUD_CONFLICT" });
        return;
      }
      const result = await mutate({
        action: "create",
        input: review.input,
        requestId: options.requestId(),
      });
      if (result)
        publish({
          createOpen: false,
          draft: newCloudCreateDraft(),
          draftKey: state.draftKey + 1,
          showValidation: false,
        });
    },
    /** Returns GitHub's install page to open, then waits for the connection to appear. */
    async connectGithub(): Promise<string | null> {
      if (!options.client || githubBlocked()) return null;
      acting = true;
      publish({ busy: "github-install", error: null });
      try {
        const intent = await options.client.request({
          action: "github-install",
          requestId: options.requestId(),
        });
        publish({ busy: null, githubWaiting: true });
        startGithubWait();
        return intent.url;
      } catch (error) {
        publish({ busy: null, error: cloudErrorCode(error) });
        return null;
      } finally {
        acting = false;
      }
    },
    cancelGithubWait() {
      stopGithubWait();
    },
    async disconnectGithub(installation: CloudGithubInstallation): Promise<boolean> {
      if (!options.client || githubBlocked()) return false;
      acting = true;
      publish({ busy: "github-remove", error: null });
      try {
        await options.client.request({
          action: "github-remove",
          requestId: options.requestId(),
          input: { installationId: installation.installationId },
        });
        publish({
          busy: null,
          github: state.github.filter(
            (item) => item.installationId !== installation.installationId,
          ),
        });
        return true;
      } catch (error) {
        publish({ busy: null, error: cloudErrorCode(error) });
        return false;
      } finally {
        acting = false;
      }
    },
    async saveEnvironment(computer: CloudComputer, name: string) {
      if (!options.client || acting || retired) return null;
      acting = true;
      try {
        const environment = await options.client.request({
          action: "environment-save",
          requestId: options.requestId(),
          input: {
            name,
            projectId: computer.projectId,
            computerId: computer.id,
            expectedComputerRevision: computer.revision,
          },
        });
        publish({ environments: [...state.environments, environment] });
        return environment;
      } catch (error) {
        publish({ error: cloudErrorCode(error) });
        return null;
      } finally {
        acting = false;
      }
    },
    async deleteEnvironment(environment: CloudEnvironment) {
      if (!options.client || acting || retired) return false;
      acting = true;
      try {
        await options.client.request({
          action: "environment-delete",
          id: environment.id,
          requestId: options.requestId(),
          input: { projectId: environment.projectId, expectedRevision: environment.revision },
        });
        publish({
          environments: state.environments.filter((item) => item.id !== environment.id),
        });
        return true;
      } catch (error) {
        publish({ error: cloudErrorCode(error) });
        return false;
      } finally {
        acting = false;
      }
    },
    defaultCreateDisabledReason,
    reviewDefaultCreate,
    createDefault,
    enableDefault,
    async saveBudget() {
      const budgetCents = cloudBudgetCents(state.budgetText);
      if (budgetCents === null) {
        publish({ error: "CLOUD_REQUEST_INVALID" });
        return;
      }
      const result = await mutate({
        action: "budget",
        requestId: options.requestId(),
        input: { budgetCents, acknowledgeStorageCharges: true },
      });
      if (result) publish({ budgetEdited: false });
    },
    /**
     * Account-scoped phone fallback preference. Turning the main switch off must
     * also stop the phone watcher from starting the computer again.
     */
    async setFallback(enabled: boolean) {
      if (!state.data) return false;
      // Older control services omit the field. Do not turn a successful
      // start/stop into an error on those peers; the phone watcher also treats
      // the absent field as enabled.
      if (state.data.usage.fallbackEnabled === undefined) return true;
      const budgetCents = state.data.usage.budgetCents ?? cloudBudgetCents(state.budgetText);
      if (budgetCents === null) {
        publish({ error: "CLOUD_REQUEST_INVALID" });
        return false;
      }
      const result = await mutate({
        action: "budget",
        requestId: options.requestId(),
        input: { budgetCents, acknowledgeStorageCharges: true, fallbackEnabled: enabled },
      });
      return !!result;
    },
    async lifecycle(
      computer: CloudComputer,
      action: "start" | "stop" | "delete" | "reconcile" | "resize",
      flags: {
        sizeId?: string;
        deleteStorage?: boolean;
        confirmStopActiveTasks?: boolean;
        confirmStopUnknownWorkload?: boolean;
      } = {},
    ) {
      if (action === "delete") {
        await deleteComputer(computer, flags.deleteStorage === true);
        return;
      }
      const current = state.data?.computers.find((item) => item.id === computer.id);
      if (!current || current.revision !== computer.revision) {
        publish({ error: "CLOUD_CONFLICT" });
        return;
      }
      if (
        action === "start" &&
        state.wake?.computerId === computer.id &&
        (state.wake.phase === "failed" || state.wake.phase === "timeout")
      ) {
        publish({ wake: null });
      }
      if (action === "stop") {
        const unknownWorkload = current.activeTasks === null;
        if (
          (unknownWorkload &&
            (flags.confirmStopActiveTasks !== true || flags.confirmStopUnknownWorkload !== true)) ||
          (!unknownWorkload && flags.confirmStopUnknownWorkload === true)
        ) {
          publish({ error: "CLOUD_CONFLICT" });
          return;
        }
      }
      const base = {
        id: computer.id,
        requestId: options.requestId(),
        input: { expectedRevision: computer.revision },
      };
      if (action === "resize") {
        const sizeId = resizeTarget(computer, flags.sizeId);
        if (!sizeId) {
          publish({ error: "CLOUD_CONFLICT" });
          return;
        }
        await mutate({ ...base, action, input: { ...base.input, sizeId } });
      } else if (action === "stop")
        await mutate({
          ...base,
          action,
          input: {
            ...base.input,
            confirmStopActiveTasks: flags.confirmStopActiveTasks === true,
            confirmStopUnknownWorkload: flags.confirmStopUnknownWorkload === true,
          },
        });
      else await mutate({ ...base, action });
    },
    connection,
    startAndConnect,
    async recoverUnknown() {
      const request = state.unknown;
      if (request) await mutate(request, true);
    },
  };
}

/** A resize needs a different size and a stopped computer; anything else is a conflict. */
function resizeTarget(computer: CloudComputer, sizeId: string | undefined): string | null {
  return sizeId && computer.status === "stopped" && sizeId !== computer.sizeId ? sizeId : null;
}

export type CloudComputersModel = ReturnType<typeof openCloudComputersModel>;
