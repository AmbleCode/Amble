// Stops a collaborator's turn, however early the stop arrives. The manager can only cancel a turn
// the agent program has accepted, so a stop asked for before that is kept until it can be done.

const FIRST_RETRY_MS = 20;
const LONGEST_RETRY_MS = 500;

const pause = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms).unref?.();
  });

export function createTurnStopper(
  /** False while there is nothing to cancel yet. */
  cancel: (agentId: string, clientMessageId: string) => Promise<boolean>,
) {
  /** Turns requested here that have not finished. */
  const running = new Set<string>();
  /** Turns that must not keep running. */
  const wanted = new Set<string>();
  const stopping = new Map<string, Promise<void>>();

  async function attempt(agentId: string, clientMessageId: string): Promise<void> {
    let wait = FIRST_RETRY_MS;
    while (running.has(clientMessageId)) {
      if (await cancel(agentId, clientMessageId)) return;
      await pause(wait);
      wait = Math.min(wait * 2, LONGEST_RETRY_MS);
    }
  }

  function stop(agentId: string, clientMessageId: string): Promise<void> {
    wanted.add(clientMessageId);
    let pending = stopping.get(clientMessageId);
    if (!pending) {
      pending = attempt(agentId, clientMessageId).finally(() => stopping.delete(clientMessageId));
      stopping.set(clientMessageId, pending);
    }
    return pending;
  }

  return {
    stop,
    /** Call once the turn has been requested. */
    begin(agentId: string, clientMessageId: string): void {
      running.add(clientMessageId);
      if (wanted.has(clientMessageId)) void stop(agentId, clientMessageId).catch(() => undefined);
    },
    finish(clientMessageId: string): void {
      running.delete(clientMessageId);
      wanted.delete(clientMessageId);
    },
  };
}
