// Adapted from Pairlet (MIT), https://github.com/heypandax/pairlet at 60c1b87,
// Copyright (c) 2026 cc-pocket authors. Licence: legal/licenses/pairlet-60c1b87-MIT.txt.

/**
 * How long the answers of an approval card that has just landed under the person's finger stay
 * inert. It outlasts the second press of a double tap or double click and is shorter than anyone
 * takes to read a request.
 */
export const APPROVAL_ARRIVAL_GUARD_MS = 400;

const MAX_KNOWN = 512;

interface Slot {
  key: string;
  armedAt: number;
  vacant: boolean;
}

/**
 * When a request's answers accept input on a surface: one place on screen where a card sits.
 *
 * - A request that becomes the card on a surface is held for the window from that instant,
 *   whether it just arrived or took the place of another card.
 * - The window is timed per surface and request, so drawing the same card again keeps its instant.
 * - A card opened on purpose is live at once: the surface held no card and the app has known the
 *   request for at least the window. A card that replaces another is never exempt.
 */
export class ApprovalArrivalGuard {
  private readonly knownAt = new Map<string, number>();
  private readonly slots = new Map<string, Slot>();

  constructor(
    private readonly clock: () => number = () => performance.now(),
    private readonly windowMs = APPROVAL_ARRIVAL_GUARD_MS,
  ) {}

  now(): number {
    return this.clock();
  }

  /** The app has learned of the request. The first call wins: a repeat is not a new arrival. */
  noteKnown(key: string): void {
    if (this.knownAt.has(key)) return;
    this.knownAt.set(key, this.clock());
    const oldest = this.knownAt.keys().next().value;
    if (this.knownAt.size > MAX_KNOWN && oldest !== undefined) this.knownAt.delete(oldest);
  }

  /** The surface now shows the request. Returns the instant from which its answers count. */
  show(surface: string, key: string): number {
    const slot = this.slots.get(surface);
    if (slot?.key === key) {
      slot.vacant = false;
      return slot.armedAt;
    }
    const now = this.clock();
    this.noteKnown(key);
    const known = this.knownAt.get(key) ?? now;
    const emptyBefore = !slot || slot.vacant;
    const armedAt = emptyBefore && now - known >= this.windowMs ? now : now + this.windowMs;
    this.slots.set(surface, { key, armedAt, vacant: false });
    return armedAt;
  }

  /** The surface stopped showing the request. A successor already shown keeps its window. */
  leave(surface: string, key: string): void {
    const slot = this.slots.get(surface);
    if (slot?.key === key) slot.vacant = true;
  }
}

/** The app's one guard. */
export const approvalArrivalGuard = new ApprovalArrivalGuard();
