import { useEffect } from "react";

/**
 * Where an edited message came from, so queueing it again puts it back there. It lives only as
 * long as the edit: sending, queueing or emptying the composer ends it.
 */
const places = new Map<string, string>();

const keyOf = (serverId: string, agentId: string) => `${serverId}\n${agentId}`;

export function rememberEditPlace(
  serverId: string,
  agentId: string,
  insertBeforeId: string | undefined,
): void {
  if (insertBeforeId) places.set(keyOf(serverId, agentId), insertBeforeId);
  else places.delete(keyOf(serverId, agentId));
}

export function takeEditPlace(serverId: string, agentId: string): string | undefined {
  const key = keyOf(serverId, agentId);
  const place = places.get(key);
  places.delete(key);
  return place;
}

/** An emptied composer is no longer editing anything. */
export function useForgetEditPlace(serverId: string, agentId: string, empty: boolean): void {
  useEffect(() => {
    if (empty) places.delete(keyOf(serverId, agentId));
  }, [agentId, empty, serverId]);
}

/** The id of the row after this one, which an edit of it goes back in front of. */
export function rowAfter(rows: readonly { id: string }[], id: string): string | undefined {
  const index = rows.findIndex((row) => row.id === id);
  return index < 0 ? undefined : rows[index + 1]?.id;
}
