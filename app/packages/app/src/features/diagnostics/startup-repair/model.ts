/**
 * Repairing the local host's startup files from the daemon startup failure page.
 *
 * Two owners stay in charge. The desktop main process diagnoses and replaces only a
 * damaged, provably disposable startup file; this model never names a path or a
 * process, and never treats a file as disposable on its own. The existing daemon start
 * service then retries, and its result — not this model's intent — decides whether the
 * local host actually started.
 */
import {
  repairDesktopStartupFiles,
  type DesktopStartupFileRepairCode,
  type DesktopStartupFileRepairResult,
} from "@/desktop/daemon/desktop-daemon";
import type { DaemonStartResult } from "@/runtime/daemon-start-service";

export interface StartupRepairDeps {
  /** The desktop host's diagnosis and repair. Injected by tests. */
  repairFiles?: () => Promise<DesktopStartupFileRepairResult | null>;
  /** The existing startup flow. Its result is the only proof that the host started. */
  retry: () => Promise<DaemonStartResult | null>;
}

export type StartupRepairStatus = "started" | "not-started" | "blocked" | "unavailable";

export type StartupRepairReport =
  | { status: "started"; repair: DesktopStartupFileRepairResult }
  | { status: "not-started"; repair: DesktopStartupFileRepairResult; error: string | null }
  | { status: "blocked"; repair: DesktopStartupFileRepairResult }
  | {
      status: "unavailable";
      reason: "command-rejected" | "response-invalid";
      error: string | null;
    };

const BLOCKING_CODES = new Set<DesktopStartupFileRepairCode>([
  "BLOCKED_START_IN_FLIGHT",
  "BLOCKED_OWNER_RUNNING",
  "BLOCKED_OWNER_UNVERIFIED",
  "BLOCKED_FILE_CHANGED",
  "BLOCKED_UNSUPPORTED_FILE",
  "FAILED_READ",
  "FAILED_REPLACE",
]);

/** A blocked or failed diagnosis never leads to a start attempt. */
export function isBlockingRepairCode(code: DesktopStartupFileRepairCode): boolean {
  return BLOCKING_CODES.has(code);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/**
 * Diagnose and repair the startup files, then retry through the existing startup flow.
 * A blocked or failed repair stops the sequence, because the file state was never
 * proven sound and the person keeps the retry button.
 */
export async function runStartupRepair(deps: StartupRepairDeps): Promise<StartupRepairReport> {
  const repairFiles = deps.repairFiles ?? repairDesktopStartupFiles;

  let repair: DesktopStartupFileRepairResult | null;
  try {
    repair = await repairFiles();
  } catch (error) {
    // An installed host that predates this command rejects it; that is not a repair.
    return { status: "unavailable", reason: "command-rejected", error: errorMessage(error) };
  }
  if (!repair) {
    return { status: "unavailable", reason: "response-invalid", error: null };
  }
  if (isBlockingRepairCode(repair.code)) {
    return { status: "blocked", repair };
  }

  const started = await deps.retry();
  if (started && started.ok) {
    return { status: "started", repair };
  }
  return { status: "not-started", repair, error: started ? started.error : null };
}
