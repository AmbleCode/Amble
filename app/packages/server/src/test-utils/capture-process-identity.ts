// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createTerminalWorkerProcessInspector } from "../terminal/terminal-worker-processes.js";
import type { ProcessExitTarget } from "./process-probe.js";

/**
 * Records which process holds `pid` while it is still running, so `waitForProcessExit` can later
 * tell it apart from a process that reused the PID.
 */
export async function captureProcessIdentity(pid: number): Promise<ProcessExitTarget> {
  const inspection = await createTerminalWorkerProcessInspector().inspect(pid);
  if (inspection.status !== "alive" || !inspection.snapshot.startedAt) {
    throw new Error(`Cannot capture the identity of process ${pid}`);
  }
  return { kind: "process-identity", pid, startedAt: inspection.snapshot.startedAt };
}
