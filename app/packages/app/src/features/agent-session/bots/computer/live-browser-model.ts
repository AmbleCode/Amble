import type { SongLiveControlState } from "@getpaseo/protocol/song-live-browser";

export const LIVE_POLL_VISIBLE_MS = 2000;
export const LIVE_POLL_HIDDEN_MS = 10000;
export const LIVE_RECONNECT_BACKOFF_MS = [500, 1000, 2000, 4000, 8000] as const;

/** Null means do not poll (offscreen, or a stream is carrying frames). */
export function pollIntervalMs(input: {
  streaming: boolean;
  onscreen: boolean;
  focused: boolean;
}): number | null {
  if (input.streaming || !input.onscreen) return null;
  return input.focused ? LIVE_POLL_VISIBLE_MS : LIVE_POLL_HIDDEN_MS;
}

export function reconnectDelayMs(attempt: number): number | null {
  return LIVE_RECONNECT_BACKOFF_MS[attempt] ?? null;
}

export type LiveViewKind = "watching" | "help" | "driving" | "recovery" | "interrupted";
export type LiveViewAction = "take" | "release" | "check" | null;

export interface LiveViewModel {
  kind: LiveViewKind;
  /** Take control is offered in every non-driving state; hand back only to the holder. */
  action: LiveViewAction;
  /** The stream is opened only while this person holds control. */
  streaming: boolean;
  /** Input controls are enabled only while streaming. */
  inputEnabled: boolean;
}

export function liveViewModel(
  state: SongLiveControlState,
  heldByYou: boolean,
  interactive: boolean,
): LiveViewModel {
  if (state.holder === "human") {
    return {
      kind: "driving",
      // Any Owner may hand back, so a hold left on a closed device is never stranded.
      action: "release",
      // A passive channel has no stream or input: the person works in the real tab.
      streaming: heldByYou && interactive,
      inputEnabled: heldByYou && interactive,
    };
  }
  if (state.recoveryRequired)
    return { kind: "recovery", action: "check", streaming: false, inputEnabled: false };
  if (state.request?.status === "waiting")
    return { kind: "help", action: "take", streaming: false, inputEnabled: false };
  if (state.request?.status === "interrupted")
    return { kind: "interrupted", action: "take", streaming: false, inputEnabled: false };
  return { kind: "watching", action: "take", streaming: false, inputEnabled: false };
}

/** Maps a press inside the rendered image to page coordinates, or null outside the page. */
export function pointToPage(input: {
  x: number;
  y: number;
  viewWidth: number;
  viewHeight: number;
  pageWidth: number;
  pageHeight: number;
}): { x: number; y: number } | null {
  const { viewWidth, viewHeight, pageWidth, pageHeight } = input;
  if (viewWidth <= 0 || viewHeight <= 0 || pageWidth <= 0 || pageHeight <= 0) return null;
  // Image is rendered with resizeMode contain: letterbox on the shorter axis.
  const scale = Math.min(viewWidth / pageWidth, viewHeight / pageHeight);
  const offsetX = (viewWidth - pageWidth * scale) / 2;
  const offsetY = (viewHeight - pageHeight * scale) / 2;
  const x = (input.x - offsetX) / scale;
  const y = (input.y - offsetY) / scale;
  if (x < 0 || y < 0 || x > pageWidth || y > pageHeight) return null;
  return { x: Math.round(x), y: Math.round(y) };
}

/** Failed screenshot polls in a row before the view says the screen is unavailable. */
export const FRAME_FAILURES_BEFORE_UNAVAILABLE = 2;

/** The next consecutive-failure count after a screenshot poll; a good frame resets it. */
export function nextFrameFailureCount(current: number, succeeded: boolean): number {
  return succeeded ? 0 : current + 1;
}

/** True once the screen has failed repeatedly and there is no frame to keep showing. */
export function frameUnavailable(failures: number, hasFrame: boolean): boolean {
  return !hasFrame && failures >= FRAME_FAILURES_BEFORE_UNAVAILABLE;
}

/**
 * The Computer pane is a side column like the Explorer. While this person holds control it widens
 * to browser size (the shared rail caps a column at 600) and returns to the shared width after.
 */
export const TAKEOVER_PANE_WIDTH = 600;

export function computerPaneRailWidth(heldByYou: boolean): number | undefined {
  return heldByYou ? TAKEOVER_PANE_WIDTH : undefined;
}
