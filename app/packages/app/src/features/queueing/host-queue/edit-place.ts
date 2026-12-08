import { useEffect, useSyncExternalStore } from "react";
import type { ComposerTextSource } from "@/composer/text-source";

/**
 * What an edit of a queued message remembers, so queueing it again puts it back where it was and
 * says who edited it. It lives only as long as the edit: sending, queueing or emptying the
 * composer ends it.
 */
export interface EditPlace {
  /** The row it goes back in front of; the end of the queue when it was last. */
  insertBeforeId?: string;
  /** The device that first queued it. */
  deviceName?: string;
}

const places = new Map<string, EditPlace>();

const keyOf = (serverId: string, agentId: string) => `${serverId}\n${agentId}`;

export function rememberEditPlace(
  serverId: string,
  agentId: string,
  place: EditPlace | undefined,
): void {
  if (place) places.set(keyOf(serverId, agentId), place);
  else places.delete(keyOf(serverId, agentId));
}

export function takeEditPlace(serverId: string, agentId: string): EditPlace | undefined {
  const key = keyOf(serverId, agentId);
  const place = places.get(key);
  places.delete(key);
  return place;
}

/** An emptied composer is no longer editing anything. */
export function useForgetEditPlace(
  serverId: string,
  agentId: string,
  text: ComposerTextSource,
  hasAttachments: boolean,
): void {
  // Only emptiness is read, so typing does not re-render the composer.
  const blank = useSyncExternalStore(
    text.subscribe,
    () => text.getSnapshot() === "",
    () => text.getSnapshot() === "",
  );
  const empty = blank && !hasAttachments;
  useEffect(() => {
    if (empty) places.delete(keyOf(serverId, agentId));
  }, [agentId, empty, serverId]);
}

/** The place of this row: in front of the next one, keeping its device name. */
export function placeOfRow(
  items: readonly { id: string; deviceName?: string }[],
  id: string,
): EditPlace | undefined {
  const index = items.findIndex((item) => item.id === id);
  if (index < 0) return undefined;
  const insertBeforeId = items[index + 1]?.id;
  const deviceName = items[index]?.deviceName;
  return {
    ...(insertBeforeId ? { insertBeforeId } : {}),
    ...(deviceName ? { deviceName } : {}),
  };
}

/** What goes on the wire when a message is queued, freshly or after an edit. */
export function queuedDetails(
  thisDevice: string,
  edit: EditPlace | undefined,
): { deviceName: string; insertBeforeId?: string; editedBy?: string } {
  if (!edit) return { deviceName: thisDevice };
  return {
    deviceName: edit.deviceName ?? thisDevice,
    editedBy: thisDevice,
    ...(edit.insertBeforeId ? { insertBeforeId: edit.insertBeforeId } : {}),
  };
}
