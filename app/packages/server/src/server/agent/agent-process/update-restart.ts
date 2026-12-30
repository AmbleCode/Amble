/**
 * Set by the supervisor to its own process id. A supervisor keeps running its old code across
 * updates, and one without this never asks the daemon to hand agents over.
 */
export const SUPERVISOR_KEEPS_AGENTS_ENV = "PASEO_SUPERVISOR_KEEPS_AGENTS";

export function supervisorKeepsAgents(
  env: NodeJS.ProcessEnv = process.env,
  parentPid: number = process.ppid,
): boolean {
  return env[SUPERVISOR_KEEPS_AGENTS_ENV] === String(parentPid);
}

export interface UpdateRestartFacts {
  /** A turn is running and none is waiting to start. */
  turnRunning: boolean;
  internal: boolean;
  hasStoredSession: boolean;
  requiresLiveSession: boolean;
  stopped: boolean;
  /** Questions this daemon holds in memory, which its process would not ask again. */
  hasHostPrompt: boolean;
  /** Background work or awaited agents counted by this daemon. */
  waitingOn: number;
}

/**
 * Whether an agent's work goes on through an update's restart, so the update need not wait for
 * it. Anything restart recovery would not reopen is work the restart cuts off.
 */
export function survivesUpdateRestart(
  facts: UpdateRestartFacts,
  handover: { supervisor: boolean; process: () => boolean },
): boolean {
  return (
    handover.supervisor &&
    facts.turnRunning &&
    !facts.internal &&
    facts.hasStoredSession &&
    !facts.requiresLiveSession &&
    !facts.stopped &&
    !facts.hasHostPrompt &&
    facts.waitingOn === 0 &&
    handover.process()
  );
}
