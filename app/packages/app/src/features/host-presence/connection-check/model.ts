import type { HostConnection, HostProfile } from "@/types/host-connection";

/** The three things a working saved computer needs, in the order they happen. */
export const CHECK_STAGES = ["reach", "signIn", "live"] as const;
export type CheckStage = (typeof CHECK_STAGES)[number];

export type StageResult =
  | { status: "passed" }
  | { status: "failed"; problem: CheckProblem; detail: string | null }
  | { status: "skipped" };

export type CheckProblem =
  | "unreachable"
  | "passwordRequired"
  | "incorrectPassword"
  | "pairingRequired"
  | "refused"
  | "otherComputer"
  | "noAnswer";

export type ConnectionReport = Record<CheckStage, StageResult>;

export interface CheckClient {
  measureLatency(input: { timeoutMs: number }): Promise<number>;
  fetchAgents(input: { page: { limit: number } }): Promise<unknown>;
  close(): Promise<void>;
}

export interface ConnectionCheckDeps {
  /** Opens its own connection, so the one Amble is using is never touched. */
  connect(input: {
    host: HostProfile;
    connection: HostConnection;
  }): Promise<{ client: CheckClient; serverId: string }>;
  /** Set when the failure is the computer answering and refusing, not silence. */
  readRefusal(error: unknown): {
    passwordProblem: "password_required" | "incorrect_password" | null;
    refused: boolean;
  };
}

const PASSED: StageResult = { status: "passed" };
const SKIPPED: StageResult = { status: "skipped" };
const STAGE_TIMEOUT_MS = 8_000;

function failed(problem: CheckProblem, error?: unknown): StageResult {
  const detail = error instanceof Error ? error.message : null;
  return { status: "failed", problem, detail };
}

function connectFailure(error: unknown, deps: ConnectionCheckDeps): ConnectionReport {
  const signInFailed = (problem: CheckProblem): ConnectionReport => ({
    reach: PASSED,
    signIn: failed(problem, error),
    live: SKIPPED,
  });
  const { passwordProblem, refused } = deps.readRefusal(error);
  if (passwordProblem === "password_required") return signInFailed("passwordRequired");
  if (passwordProblem === "incorrect_password") return signInFailed("incorrectPassword");
  if (refused) return signInFailed("refused");
  // Thrown before anything is dialled: this device holds no sign-in for the route.
  if (error instanceof Error && error.message === "OWNER_REPAIR_REQUIRED") {
    return { reach: SKIPPED, signIn: failed("pairingRequired"), live: SKIPPED };
  }
  return { reach: failed("unreachable", error), signIn: SKIPPED, live: SKIPPED };
}

export async function checkConnection(
  input: { host: HostProfile; connection: HostConnection },
  deps: ConnectionCheckDeps,
): Promise<ConnectionReport> {
  let opened: { client: CheckClient; serverId: string };
  try {
    opened = await deps.connect(input);
  } catch (error) {
    return connectFailure(error, deps);
  }
  const { client, serverId } = opened;
  try {
    if (serverId !== input.host.serverId) {
      return { reach: PASSED, signIn: failed("otherComputer"), live: SKIPPED };
    }
    // Signing in only proves the greeting. Ask for something over the open connection too.
    await client.measureLatency({ timeoutMs: STAGE_TIMEOUT_MS });
    await client.fetchAgents({ page: { limit: 1 } });
    return { reach: PASSED, signIn: PASSED, live: PASSED };
  } catch (error) {
    return { reach: PASSED, signIn: PASSED, live: failed("noAnswer", error) };
  } finally {
    await client.close().catch(() => undefined);
  }
}

/** Maximum automatic repair+recheck cycles after a failed connection check. */
export const MAX_CONNECTION_REPAIR_ATTEMPTS = 5;

const NON_REPAIRABLE_PROBLEMS = new Set<CheckProblem>([
  "refused",
  "pairingRequired",
  "passwordRequired",
  "incorrectPassword",
  "otherComputer",
]);

/** Repair only when no saved route passes: a working one means the computer is reachable. */
export function needsRepair(reports: readonly ConnectionReport[]): boolean {
  return !reports.some((report) =>
    CHECK_STAGES.every((stage) => report[stage].status !== "failed"),
  );
}

/** Never retry/repair a deliberate host refusal, missing pairing, password error, or host mismatch. */
export function canAttemptAutoRepair(reports: readonly ConnectionReport[]): boolean {
  if (!needsRepair(reports)) return false;
  for (const report of reports) {
    for (const stage of CHECK_STAGES) {
      const result = report[stage];
      if (result.status === "failed" && NON_REPAIRABLE_PROBLEMS.has(result.problem)) {
        return false;
      }
    }
  }
  return true;
}

export type AutoRepairStatus =
  | "healthy"
  | "connected"
  | "blocked"
  | "no_previous_routes"
  | "failed";

export interface AutoRepairProgress<TOutcome> {
  phase: "checking" | "repairing";
  attempt: number;
  maxAttempts: number;
  reports: readonly ConnectionReport[];
  outcome: TOutcome | null;
}

export interface AutoRepairResult<TOutcome> {
  status: AutoRepairStatus;
  attempts: number;
  reports: ConnectionReport[];
  outcome: TOutcome | null;
}

/**
 * Automatically check previously connected routes and, on transient failures only, run up to
 * `maxAttempts` repair+recheck cycles. Stops immediately when healthy, when the host refused or
 * disconnected access, or when no previously connected paths exist.
 */
export async function runAutoConnectionCheckAndRepair<TOutcome extends { connected: boolean }>(
  input: {
    routes: readonly HostConnection[];
    maxAttempts?: number;
    isAccessEnded(): boolean;
    isCancelled?(): boolean;
    onProgress?(progress: AutoRepairProgress<TOutcome>): void;
  },
  deps: {
    check(connection: HostConnection): Promise<ConnectionReport>;
    repair(routes: readonly HostConnection[]): Promise<TOutcome>;
    wait(ms: number): Promise<void>;
    retryDelayMs?(attempt: number): number;
  },
): Promise<AutoRepairResult<TOutcome>> {
  const maxAttempts = input.maxAttempts ?? MAX_CONNECTION_REPAIR_ATTEMPTS;
  const cancelled = () => input.isCancelled?.() === true;
  const retryDelayMs = deps.retryDelayMs ?? ((attempt: number) => attempt * 1_000);

  if (input.routes.length === 0) {
    return { status: "no_previous_routes", attempts: 0, reports: [], outcome: null };
  }

  const checkAll = async (
    attempt: number,
    outcome: TOutcome | null,
  ): Promise<ConnectionReport[]> => {
    const reports: ConnectionReport[] = [];
    for (const route of input.routes) {
      if (cancelled()) return reports;
      const report = await deps.check(route);
      reports.push(report);
      if (!cancelled()) {
        input.onProgress?.({
          phase: "checking",
          attempt,
          maxAttempts,
          reports: [...reports],
          outcome,
        });
      }
    }
    return reports;
  };

  input.onProgress?.({ phase: "checking", attempt: 0, maxAttempts, reports: [], outcome: null });
  const initialReports = await checkAll(0, null);
  if (cancelled())
    return { status: "blocked", attempts: 0, reports: initialReports, outcome: null };
  if (!needsRepair(initialReports)) {
    return { status: "healthy", attempts: 0, reports: initialReports, outcome: null };
  }
  if (input.isAccessEnded() || !canAttemptAutoRepair(initialReports)) {
    return { status: "blocked", attempts: 0, reports: initialReports, outcome: null };
  }

  let lastReports = initialReports;
  let lastOutcome: TOutcome | null = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    if (cancelled() || input.isAccessEnded()) {
      return {
        status: "blocked",
        attempts: attempt - 1,
        reports: lastReports,
        outcome: lastOutcome,
      };
    }
    input.onProgress?.({
      phase: "repairing",
      attempt,
      maxAttempts,
      reports: lastReports,
      outcome: lastOutcome,
    });
    lastOutcome = await deps.repair(input.routes);
    if (cancelled()) {
      return { status: "blocked", attempts: attempt, reports: lastReports, outcome: lastOutcome };
    }
    lastReports = await checkAll(attempt, lastOutcome);
    if (cancelled()) {
      return { status: "blocked", attempts: attempt, reports: lastReports, outcome: lastOutcome };
    }
    if (!needsRepair(lastReports) || lastOutcome.connected) {
      return { status: "connected", attempts: attempt, reports: lastReports, outcome: lastOutcome };
    }
    if (input.isAccessEnded() || !canAttemptAutoRepair(lastReports)) {
      return { status: "blocked", attempts: attempt, reports: lastReports, outcome: lastOutcome };
    }
    if (attempt < maxAttempts) {
      await deps.wait(retryDelayMs(attempt));
    }
  }
  return { status: "failed", attempts: maxAttempts, reports: lastReports, outcome: lastOutcome };
}
