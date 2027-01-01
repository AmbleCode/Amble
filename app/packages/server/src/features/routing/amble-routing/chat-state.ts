import {
  LYRE_ROUTING_BACKUPS_LABEL,
  LYRE_ROUTING_ENABLED_LABEL,
  type AmbleRoutingStrategy,
} from "@getpaseo/protocol/amble-routing";

/**
 * Chat labels are a display mirror only. Whether a chat is routed, which entry it is on and which
 * services hold its history live in `RoutingChatStore` (host storage); no decision reads a label,
 * because any client with write access can set a label.
 */
export const AMBLE_ROUTING_LABEL_PREFIX = "amble.routing.";
/** Entry the chat is on now. */
export const AMBLE_ROUTING_ENTRY_LABEL = "amble.routing.entry";
/** Doc-specified label naming the list; this host has one list, so its value is "default". */
export const AMBLE_ROUTING_LIST_LABEL = "amble.routing.list";
/** Existing Automatic same-service failover. A chat uses it or Amble Routing, never both. */
const AUTO_FAILOVER_LABEL = "amble.keys.autoFailover";

export interface ChatRoutingState {
  currentEntryId: string | null;
  modeCeiling?: number;
  usedServices: ReadonlySet<string>;
  /** How this chat picks its starting entry. Absent keeps the ordered priority behavior. */
  strategy?: AmbleRoutingStrategy;
  /**
   * Host-validated entry ids from the Bot's `amble.routing.backups` label. It only narrows the
   * host list on a failover; starting and creating a chat still use the host list.
   */
  backupEntryIds?: readonly string[];
  /**
   * Entries this chat recently failed to start on. A new request does not return to them yet; a
   * failover uses one only when nothing else is left.
   */
  pausedEntryIds?: ReadonlySet<string>;
}

/** The earlier spelling, which callers and stored chats can still carry. */
const EARLIER_ROUTING_LABEL_PREFIX = "lyre.routing.";
const EARLIER_ROUTING_BACKUPS_LABEL = "lyre.routing.backups";

/** Drop every routing label, except the Bot's own backup list (ids that only narrow it). */
export function stripRoutingLabels<T extends Record<string, string> | undefined>(labels: T): T {
  if (!labels) return labels;
  return Object.fromEntries(
    Object.entries(labels).filter(
      ([key]) =>
        key === LYRE_ROUTING_BACKUPS_LABEL ||
        key === EARLIER_ROUTING_BACKUPS_LABEL ||
        !(
          key.startsWith(AMBLE_ROUTING_LABEL_PREFIX) || key.startsWith(EARLIER_ROUTING_LABEL_PREFIX)
        ),
    ),
  ) as T;
}

/** Display labels for a chat that is on an entry. Written by the host after its own state. */
export function routingLabels(input: { entryId: string }): Record<string, string> {
  return {
    [LYRE_ROUTING_ENABLED_LABEL]: "true",
    [AMBLE_ROUTING_LIST_LABEL]: "default",
    [AMBLE_ROUTING_ENTRY_LABEL]: input.entryId,
  };
}

/** A new routed chat also turns Automatic off: a chat uses Amble Routing or Automatic, never both. */
export function routingCreationLabels(input: { entryId: string }): Record<string, string> {
  return { ...routingLabels(input), [AUTO_FAILOVER_LABEL]: "false" };
}
