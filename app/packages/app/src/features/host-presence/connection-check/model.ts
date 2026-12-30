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

/** Repair only when no saved route passes: a working one means the computer is reachable. */
export function needsRepair(reports: readonly ConnectionReport[]): boolean {
  return !reports.some((report) =>
    CHECK_STAGES.every((stage) => report[stage].status !== "failed"),
  );
}
