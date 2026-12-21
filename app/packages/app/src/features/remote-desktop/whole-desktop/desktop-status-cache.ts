import type { StreamDesktopAvailability } from "@getpaseo/protocol/whole-desktop";

/**
 * Short-lived, single-consumer handoff from the status probe that renders the
 * source chooser to the viewer that opens immediately from it. The host still
 * authorizes every open request; this only avoids paying a second status
 * round trip in the common click-a-source path.
 */
const DEFAULT_FRESH_MS = 15_000;
const remembered = new WeakMap<object, { availability: StreamDesktopAvailability; at: number }>();

export function rememberDesktopStatus(
  client: object,
  availability: StreamDesktopAvailability,
): void {
  remembered.set(client, { availability, at: Date.now() });
}

export function takeFreshDesktopStatus(
  client: object,
  maxAgeMs = DEFAULT_FRESH_MS,
): StreamDesktopAvailability | null {
  const entry = remembered.get(client);
  if (!entry) return null;
  remembered.delete(client);
  if (Date.now() - entry.at > maxAgeMs) return null;
  return entry.availability.available && entry.availability.protocol === "native"
    ? entry.availability
    : null;
}

export function forgetDesktopStatus(client: object): void {
  remembered.delete(client);
}
