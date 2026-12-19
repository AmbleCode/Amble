// Messages between the app window and its floating live card window. Adapted from Hermes
// Conduit (MIT, Copyright (c) 2026 Hermes Conduit): the floating card state and controls of
// ios/Conduit/Cards/FloatingLiveCardController.swift.
// Both ends validate with these readers, because either renderer could send anything.
import {
  parseGenerativeResult,
  type GenerativeResult,
} from "@getpaseo/protocol/bot-generative-results";

export const FLOATING_LIVE_CARD_CHANNELS = {
  open: "amble:floating-live-card:open",
  close: "amble:floating-live-card:close",
  state: "amble:floating-live-card:state",
  control: "amble:floating-live-card:control",
} as const;

/** The argument the preload sees in the floating card window. */
export const FLOATING_LIVE_CARD_ARGUMENT = "--amble-floating-live-card";

const FLOATING_DISPLAY_CARDS = new Set<GenerativeResult["component"]>([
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

export const FLOATING_CARD_CORNERS = [
  "topLeading",
  "topTrailing",
  "bottomLeading",
  "bottomTrailing",
] as const;
export type FloatingCardCorner = (typeof FLOATING_CARD_CORNERS)[number];

export interface FloatingLiveCardOverlaySource {
  serverId: string;
  agentId: string;
}

export interface FloatingLiveCardOverlayState {
  card: GenerativeResult;
  source: FloatingLiveCardOverlaySource;
  paused: boolean;
  expanded: boolean;
  corner: FloatingCardCorner;
}

export type FloatingLiveCardControl =
  | { type: "ready" }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "toggle-pause" }
  | { type: "expand" }
  | { type: "collapse" }
  | { type: "toggle-expand" }
  | { type: "restore" }
  | { type: "close" }
  | { type: "closed" }
  | { type: "corner"; corner: FloatingCardCorner };

const CONTROL_TYPES = new Set<string>([
  "ready",
  "pause",
  "resume",
  "toggle-pause",
  "expand",
  "collapse",
  "toggle-expand",
  "restore",
  "close",
  "closed",
  "corner",
]);

export const isFloatingCardCorner = (value: unknown): value is FloatingCardCorner =>
  typeof value === "string" && (FLOATING_CARD_CORNERS as readonly string[]).includes(value);

const readId = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  if (value.length < 1 || value.length > 400) return null;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F]/.test(value)) return null;
  return value;
};

export function readFloatingLiveCardControl(value: unknown): FloatingLiveCardControl | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const type = record.type;
  if (typeof type !== "string" || !CONTROL_TYPES.has(type)) return null;
  if (type === "corner") {
    return isFloatingCardCorner(record.corner) ? { type, corner: record.corner } : null;
  }
  return { type } as FloatingLiveCardControl;
}

export function readFloatingLiveCardOverlayState(
  value: unknown,
): FloatingLiveCardOverlayState | null {
  if (typeof value !== "object" || value === null) return null;
  const record = value as Record<string, unknown>;
  const cardRecord = record.card;
  if (typeof cardRecord !== "object" || cardRecord === null) return null;
  const rawCard = cardRecord as { component?: unknown; value?: unknown };
  const card = parseGenerativeResult(rawCard.component, rawCard.value);
  if (!card || !FLOATING_DISPLAY_CARDS.has(card.component)) return null;
  const rawSource = record.source;
  if (typeof rawSource !== "object" || rawSource === null) return null;
  const sourceRecord = rawSource as Record<string, unknown>;
  const serverId = readId(sourceRecord.serverId);
  const agentId = readId(sourceRecord.agentId);
  if (!serverId || !agentId) return null;
  if (typeof record.paused !== "boolean" || typeof record.expanded !== "boolean") {
    return null;
  }
  if (!isFloatingCardCorner(record.corner)) return null;
  return {
    card,
    source: { serverId, agentId },
    paused: record.paused,
    expanded: record.expanded,
    corner: record.corner,
  };
}
