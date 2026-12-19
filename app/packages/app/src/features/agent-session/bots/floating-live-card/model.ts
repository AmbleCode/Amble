// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 Hermes Conduit):
// ios/Conduit/Cards/FloatingLiveCardThrottle.swift,
// ios/Conduit/Cards/FloatingLiveCardController.swift (corner snapping), and
// ios/ConduitTests/RichCardTests+Floating.swift.
import type { GenerativeResult } from "@getpaseo/protocol/bot-generative-results";

export const FLOATING_LIVE_CARD_DEFAULT_INTERVAL_MS = 1000;

/**
 * Self-contained display cards that can be drawn from a snapshot in a desktop
 * Picture in Picture window. Questions, forms, pages, maps and activity reports
 * keep their interactive or host-dependent owners in the chat.
 */
const FLOATABLE = new Set<GenerativeResult["component"]>([
  "show_bar_chart",
  "show_line_chart",
  "show_pie_chart",
  "show_progress",
  "show_table",
  "show_record",
  "show_metrics",
  "show_checklist",
  "show_notice",
  "show_quote",
]);

export function isFloatEligible(
  result: GenerativeResult | null | undefined,
): result is GenerativeResult {
  return Boolean(result && FLOATABLE.has(result.component));
}

export type FloatingCardCorner = "topLeading" | "topTrailing" | "bottomLeading" | "bottomTrailing";

export const FLOATING_CARD_CORNERS: readonly FloatingCardCorner[] = [
  "topLeading",
  "topTrailing",
  "bottomLeading",
  "bottomTrailing",
];

/** Snaps a dragged card centre to the nearest corner of the container. */
export function nearestFloatingCardCorner(
  point: { x: number; y: number },
  container: { width: number; height: number },
): FloatingCardCorner {
  const isRight = point.x >= container.width / 2;
  const isBottom = point.y >= container.height / 2;
  if (isBottom) return isRight ? "bottomTrailing" : "bottomLeading";
  return isRight ? "topTrailing" : "topLeading";
}

const normalizeText = (text: string) => text.trim().replace(/\s+/g, " ");

/** The title a card shows, used for the floating header and live identity. */
export function liveCardDisplayTitle(result: GenerativeResult): string {
  if (result.component === "show_quote") {
    return normalizeText(result.value.attribution);
  }
  const titled = result.value as { title?: unknown };
  if (typeof titled.title === "string" && titled.title.trim()) {
    return normalizeText(titled.title);
  }
  return result.component;
}

/**
 * Amble cards have no explicit live name; a card stays the same live card
 * while its component and displayed title (or quote attribution) match.
 */
export function liveCardIdentity(result: GenerativeResult): string {
  return result.component + ":" + liveCardDisplayTitle(result);
}

export type FloatingLiveCardPhase = "active" | "done" | "problem";

/** The completion/health phase adapted from Hermes' status card. */
export function liveCardPhase(result: GenerativeResult): FloatingLiveCardPhase {
  switch (result.component) {
    case "show_progress":
      return result.value.points.every((point) => point.value >= point.target) ? "done" : "active";
    case "show_checklist":
      return result.value.items.every((item) => item.done) ? "done" : "active";
    case "show_notice":
      return result.value.tone === "negative" ? "problem" : "active";
    default:
      return "active";
  }
}

/** Whether an update should bypass throttling (done, problem, or a new card). */
export function isUrgentLiveCardChange(
  previous: GenerativeResult | null | undefined,
  next: GenerativeResult,
): boolean {
  if (!previous) return true;
  if (liveCardIdentity(previous) !== liveCardIdentity(next)) return true;
  const nextPhase = liveCardPhase(next);
  if (nextPhase !== liveCardPhase(previous)) {
    return nextPhase === "done" || nextPhase === "problem";
  }
  return false;
}

export type FloatingLiveCardThrottleDecision = { kind: "now" } | { kind: "at"; at: number };

/** Pure, time-injected port of Hermes' FloatingLiveCardThrottle. */
export class FloatingLiveCardThrottle {
  readonly interval: number;
  private lastRenderedAt: number | null = null;
  private hasPending = false;

  constructor(interval: number = FLOATING_LIVE_CARD_DEFAULT_INTERVAL_MS) {
    this.interval = Math.max(0, interval);
  }

  get holdsPending(): boolean {
    return this.hasPending;
  }

  offer(now: number, urgent = false): FloatingLiveCardThrottleDecision {
    if (this.lastRenderedAt === null) {
      this.lastRenderedAt = now;
      this.hasPending = false;
      return { kind: "now" };
    }
    const next = this.lastRenderedAt + this.interval;
    if (urgent || now >= next) {
      this.lastRenderedAt = now;
      this.hasPending = false;
      return { kind: "now" };
    }
    this.hasPending = true;
    return { kind: "at", at: next };
  }

  consumeDue(now: number): boolean {
    if (!this.hasPending) return false;
    if (this.lastRenderedAt !== null && now < this.lastRenderedAt + this.interval) {
      return false;
    }
    this.lastRenderedAt = now;
    this.hasPending = false;
    return true;
  }

  markRendered(now: number): void {
    this.lastRenderedAt = now;
    this.hasPending = false;
  }

  reset(): void {
    this.lastRenderedAt = null;
    this.hasPending = false;
  }
}
