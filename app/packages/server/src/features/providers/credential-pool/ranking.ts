import type { PoolStrategy, PooledCredential } from "./types.js";

export interface RankedConnection {
  connectionId: string;
  entry: PooledCredential;
}

export interface RankingInput {
  connections: readonly RankedConnection[];
  currentId: string;
  strategyOf(provider: string): PoolStrategy;
  random?: () => number;
  /**
   * How much of its limits a connection has left (0 to 100), when known. Used only on the default
   * strategy (`fill_first`): known accounts take the saved places of known accounts, most room
   * first; an unknown one keeps its own place.
   */
  roomOf?: (connectionId: string) => number | undefined;
}

/**
 * The pool's order for a whole list of candidates, so a failover can walk it. One switching list can
 * span two pool providers (Codex sign-ins and OpenAI keys): groups holding a sign-in come first,
 * and each group follows its own strategy.
 */
export function rankConnections(input: RankingInput): string[] {
  const groups = new Map<string, RankedConnection[]>();
  for (const connection of input.connections) {
    const group = groups.get(connection.entry.provider) ?? [];
    group.push(connection);
    groups.set(connection.entry.provider, group);
  }
  const signInFirst = (group: RankedConnection[]) =>
    group.some((item) => item.entry.authType === "oauth") ? 0 : 1;
  return [...groups.entries()]
    .sort(([, left], [, right]) => signInFirst(left) - signInFirst(right))
    .flatMap(([provider, group]) => orderGroup(group, input.strategyOf(provider), input))
    .map((item) => item.connectionId);
}

function orderGroup(
  group: RankedConnection[],
  strategy: PoolStrategy,
  input: RankingInput,
): RankedConnection[] {
  const ordered = [...group].sort((a, b) => a.entry.priority - b.entry.priority);
  if (strategy === "least_used")
    return ordered.sort((a, b) => a.entry.requestCount - b.entry.requestCount);
  if (strategy === "random") {
    const random = input.random ?? Math.random;
    for (let index = ordered.length - 1; index > 0; index -= 1) {
      const other = Math.min(Math.floor(random() * (index + 1)), index);
      [ordered[index], ordered[other]] = [ordered[other], ordered[index]];
    }
    return ordered;
  }
  if (strategy === "round_robin") {
    const at = ordered.findIndex((item) => item.connectionId === input.currentId);
    if (at >= 0) return [...ordered.slice(at + 1), ...ordered.slice(0, at + 1)];
  }
  if (strategy === "fill_first" && input.roomOf) return byRoom(ordered, input.roomOf);
  return ordered;
}

function byRoom(
  ordered: RankedConnection[],
  roomOf: (connectionId: string) => number | undefined,
): RankedConnection[] {
  const known = ordered.flatMap((item, place) => {
    const room = roomOf(item.connectionId);
    return room === undefined ? [] : [{ item, place, room }];
  });
  // Stable: equal room keeps the saved order.
  const ranked = [...known].sort((a, b) => b.room - a.room);
  const result = [...ordered];
  known.forEach((slot, index) => {
    result[slot.place] = ranked[index].item;
  });
  return result;
}
