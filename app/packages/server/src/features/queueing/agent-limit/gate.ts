/**
 * The agent limit: at most N agents at work on this computer at once. A chat that would start a
 * new turn past the limit waits in its own message queue until a slot frees.
 *
 * Adapted from bb's concurrency-limit plugin (MIT); see NOTICE.md beside this file.
 */

export interface AgentLimitAgent {
  id: string;
  /** The chat that created this one, if any. */
  parentId: string | null;
  /** A turn is starting or running. */
  running: boolean;
  /** The turn is paused on a permission request or a question for the person. */
  waitingOnPerson: boolean;
}

export interface AgentStartSlot {
  /** Call once the start was handed over or abandoned. The running turn holds the slot after. */
  release(): void;
}

export interface AgentStartGate {
  /**
   * Asks to start a new turn in `agentId`, which is idle. Null means it has to wait; ask again
   * later. `onBehalfOf` names agents that may be waiting for this turn, such as a message's sender.
   */
  tryStart(agentId: string, onBehalfOf?: readonly string[]): AgentStartSlot | null;
  /** Whether the last answer for this agent was "wait". */
  isWaiting(agentId: string): boolean;
  /** The agent no longer wants to start: its queue was emptied, stopped or sent by hand. */
  forget(agentId: string): void;
}

interface Waiter {
  lastAsked: number;
}

/** A waiter polls about every two seconds. One that stopped asking gives up its place. */
export const WAITER_STALE_MS = 15_000;
const UNLIMITED: AgentStartSlot = { release: () => undefined };

export function createAgentStartGate(input: {
  /** 0 or less is off. */
  limit(): number;
  agents(): readonly AgentLimitAgent[];
  now?(): number;
}): AgentStartGate {
  const now = input.now ?? Date.now;
  /** Insertion order is arrival order, so the chat that has waited longest goes first. */
  const waiters = new Map<string, Waiter>();
  /** Starts that were allowed and have not reached their turn yet. */
  const starting = new Map<string, number>();

  function prune(): void {
    const oldest = now() - WAITER_STALE_MS;
    for (const [id, waiter] of waiters) if (waiter.lastAsked < oldest) waiters.delete(id);
  }

  function reserve(agentId: string): AgentStartSlot {
    waiters.delete(agentId);
    starting.set(agentId, (starting.get(agentId) ?? 0) + 1);
    let held = true;
    return {
      release() {
        if (!held) return;
        held = false;
        const left = (starting.get(agentId) ?? 1) - 1;
        if (left > 0) starting.set(agentId, left);
        else starting.delete(agentId);
      },
    };
  }

  function ancestorsOf(id: string, parents: Map<string, string | null>): Set<string> {
    const found = new Set<string>();
    let next = parents.get(id) ?? null;
    while (next !== null && next !== id && !found.has(next)) {
      found.add(next);
      next = parents.get(next) ?? null;
    }
    return found;
  }

  return {
    tryStart(agentId, onBehalfOf = []) {
      const limit = input.limit();
      if (!(limit > 0)) {
        waiters.clear();
        return UNLIMITED;
      }
      prune();
      const agents = input.agents();
      const parents = new Map(agents.map((agent) => [agent.id, agent.parentId]));
      const busy = new Set(starting.keys());
      for (const agent of agents) if (agent.running) busy.add(agent.id);
      // Already at work: this is not a new agent.
      if (busy.has(agentId)) return reserve(agentId);

      /** Agents with work underneath them. They are waiting on it, so they take no slot. */
      const delegating = new Set<string>();
      for (const id of busy)
        for (const ancestor of ancestorsOf(id, parents)) delegating.add(ancestor);

      // A running agent that may be waiting for this turn always gets one turn going underneath
      // it. Without this a full computer deadlocks: every slot held by a parent whose child waits.
      const owners = new Set([...ancestorsOf(agentId, parents), ...onBehalfOf]);
      owners.delete(agentId);
      for (const owner of owners)
        if (busy.has(owner) && !delegating.has(owner)) return reserve(agentId);

      const paused = new Set(
        agents.filter((agent) => agent.waitingOnPerson).map((agent) => agent.id),
      );
      let taken = 0;
      for (const id of busy) if (!delegating.has(id) && !paused.has(id)) taken += 1;
      const free = limit - taken;

      if (!waiters.has(agentId)) waiters.set(agentId, { lastAsked: now() });
      else waiters.get(agentId)!.lastAsked = now();
      const place = [...waiters.keys()].indexOf(agentId);
      return place < free ? reserve(agentId) : null;
    },
    isWaiting: (agentId) => input.limit() > 0 && waiters.has(agentId),
    forget(agentId) {
      waiters.delete(agentId);
    },
  };
}
