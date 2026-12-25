import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";

/**
 * Chooses how each input event of one session reaches the host. The direct
 * channel on the media peer skips the daemon (ADR-0336). The daemon path stays
 * for hosts without it and whenever the channel is not open.
 *
 * The two paths have different delays, so a press and its release take the same
 * one, and nothing switches to the faster path while a relayed press could still
 * be in flight. Pointer moves carry their own position and may switch at once.
 */

/** How long after a relayed press, key or text the faster path stays unused. */
const SETTLE_MS = 500;

export interface DesktopInputRouteOptions {
  /**
   * Elevated input (COMPAT(elevatedChannel)). True means the event was taken and
   * goes no further. Absent, or false, leaves routing exactly as it was.
   */
  elevated?(event: StreamInputEvent): boolean;
  /** Sends on the direct channel, or returns false when it cannot. */
  direct(event: StreamInputEvent): boolean;
  relay(event: StreamInputEvent): void;
  nowMs?: () => number;
}

/** What one event holds down or lets go, or null when it holds nothing. */
function hold(event: StreamInputEvent): { id: string; down: boolean } | null {
  if (event.kind === "key")
    return { id: `key:${event.code ?? event.key}`, down: event.down !== false };
  if ((event.kind === "pointer" || event.kind === "pointer-relative") && event.down !== undefined)
    return { id: `button:${event.button ?? "left"}`, down: event.down };
  // A stroke or a contact is held from its press to its lift or cancel, like a button.
  if (event.kind === "pen" && event.phase !== "hover" && event.phase !== "move")
    return { id: "pen", down: event.phase === "down" };
  if (event.kind === "touch" && event.phase !== "move")
    return { id: `touch:${event.id}`, down: event.phase === "down" };
  return null;
}

/** Repeating motion carries its own state and may take the faster path at once. */
function isMotion(event: StreamInputEvent): boolean {
  return (
    (event.kind === "pointer" && event.down === undefined) ||
    (event.kind === "pointer-relative" && event.down === undefined) ||
    (event.kind === "pen" && (event.phase === "hover" || event.phase === "move")) ||
    (event.kind === "touch" && event.phase === "move")
  );
}

export function createDesktopInputRoute(
  options: DesktopInputRouteOptions,
): (event: StreamInputEvent) => void {
  const now = options.nowMs ?? Date.now;
  const relayedHolds = new Set<string>();
  let relayedAt = -Infinity;
  return (event) => {
    if (options.elevated?.(event) === true) return;
    const move = isMotion(event);
    const settled = relayedHolds.size === 0 && (move || now() - relayedAt >= SETTLE_MS);
    if (settled && options.direct(event)) return;
    options.relay(event);
    if (!move) relayedAt = now();
    const held = hold(event);
    if (!held) return;
    if (held.down) relayedHolds.add(held.id);
    else relayedHolds.delete(held.id);
  };
}
