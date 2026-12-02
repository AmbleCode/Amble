// The credential pool keeps one account order per computer (ADR-0341). A chat follows it unless
// someone gives that chat its own order.
import type { PoolEntrySummary } from "@getpaseo/protocol/credential-pool";

/** The latest order each computer reported. */
const latest = new Map<string, readonly string[]>();
/** Every computer order handed out, so a draft that kept it is not given an order of its own. */
const issued = new Set<string>();

export function rememberComputerOrder(serverId: string, order: readonly string[]): void {
  latest.set(serverId, order);
  issued.add(JSON.stringify(order));
}

/** Whether any of these connections belongs to a computer that keeps the order itself. */
export function followsComputerOrder(ids: readonly string[]): boolean {
  return [...latest.values()].some((order) => ids.some((id) => order.includes(id)));
}

/** A chat's own order, or the computers' orders when it has none. */
export function orderForDisplay(order: readonly string[]): readonly string[] {
  return order.length > 0 ? order : [...latest.values()].flat();
}

/** The order to save on a new chat: empty when it only follows its computer. */
export function chatOwnOrder(order: readonly string[] | undefined): string[] {
  if (!order || issued.has(JSON.stringify(order))) return [];
  return [...order];
}

export interface PoolMove {
  provider: string;
  id: string;
  position: number;
}

/**
 * The pool moves that give a computer the order this device saved before the pool kept it.
 * Listed accounts lead in the saved order; the others follow as they were. `migrated` names the
 * saved ids this computer holds, which the device can then forget.
 */
export function planOrderMigration(
  entries: readonly PoolEntrySummary[],
  saved: readonly string[],
): { moves: PoolMove[]; migrated: string[] } {
  const position = new Map(saved.map((id, index) => [id, index]));
  const moves: PoolMove[] = [];
  const migrated: string[] = [];
  for (const provider of new Set(entries.map((entry) => entry.provider))) {
    const current = entries
      .filter((entry) => entry.provider === provider)
      .sort((left, right) => left.priority - right.priority);
    const rankOf = (entry: PoolEntrySummary) => position.get(entry.connection?.id ?? "");
    const listed = current
      .filter((entry) => rankOf(entry) !== undefined)
      .sort((left, right) => rankOf(left)! - rankOf(right)!);
    if (listed.length === 0) continue;
    migrated.push(...listed.map((entry) => entry.connection!.id));
    const target = [...listed, ...current.filter((entry) => rankOf(entry) === undefined)];
    target.forEach((entry, index) => {
      const from = current.indexOf(entry);
      if (from === index) return;
      current.splice(from, 1);
      current.splice(index, 0, entry);
      moves.push({ provider, id: entry.id, position: index });
    });
  }
  return { moves, migrated };
}
