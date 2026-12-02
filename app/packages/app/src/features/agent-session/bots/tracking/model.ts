import {
  SONG_TRACKING_MAX_CONTAINS,
  SONG_TRACKING_MAX_TITLE,
  SONG_TRACKING_MAX_URL,
  SONG_TRACKING_MIN_INTERVAL_MINUTES,
  type SongTracking,
  type SongTrackingInput,
} from "@getpaseo/protocol/song-tracking";

/** The Owner picks the interval. None is preselected; the shortest is the 15-minute floor. */
export const INTERVAL_CHOICES = [15, 30, 60, 360, 1440, 10080] as const;
export type IntervalChoice = (typeof INTERVAL_CHOICES)[number];
export type ConditionKind = "change" | "contains" | "price";
export const CONDITION_KINDS: readonly ConditionKind[] = ["change", "contains", "price"];

export interface TrackingDraft {
  title: string;
  url: string;
  condition: ConditionKind | null;
  contains: string;
  price: string;
  intervalMinutes: IntervalChoice | null;
}
export const emptyTrackingDraft: TrackingDraft = {
  title: "",
  url: "",
  condition: null,
  contains: "",
  price: "",
  intervalMinutes: null,
};

export type DraftError =
  | "errTitle"
  | "errUrl"
  | "errCondition"
  | "errContains"
  | "errPrice"
  | "errInterval";

/** Only a number such as 9, 9.99 or 9,99. Never a currency word and never an expression. */
export function parsePrice(text: string): number | null {
  const match = /^\s*(\d{1,12})(?:[.,](\d{1,4}))?\s*$/.exec(text);
  if (!match) return null;
  const value = Number(`${match[1]}.${match[2] ?? "0"}`);
  return value > 0 && value <= 1_000_000_000 ? value : null;
}

export function isHttpsUrl(text: string): boolean {
  const value = text.trim();
  if (value.length === 0 || value.length > SONG_TRACKING_MAX_URL) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:" && url.hostname.length > 0 && !url.username && !url.password;
  } catch {
    return false;
  }
}

export function draftError(draft: TrackingDraft): DraftError | null {
  const title = draft.title.trim();
  if (title.length === 0 || title.length > SONG_TRACKING_MAX_TITLE) return "errTitle";
  if (!isHttpsUrl(draft.url)) return "errUrl";
  if (draft.condition === null) return "errCondition";
  if (draft.condition === "contains") {
    const text = draft.contains.trim();
    if (text.length === 0 || text.length > SONG_TRACKING_MAX_CONTAINS) return "errContains";
  }
  if (draft.condition === "price" && parsePrice(draft.price) === null) return "errPrice";
  if (draft.intervalMinutes === null || draft.intervalMinutes < SONG_TRACKING_MIN_INTERVAL_MINUTES)
    return "errInterval";
  return null;
}

/** Null until the draft is valid, so nothing invalid is ever sent. */
export function draftToInput(botId: string, draft: TrackingDraft): SongTrackingInput | null {
  if (draftError(draft) !== null || draft.intervalMinutes === null) return null;
  let condition: SongTrackingInput["condition"] = { kind: "change" };
  if (draft.condition === "contains") condition = { kind: "contains", text: draft.contains.trim() };
  if (draft.condition === "price") {
    const below = parsePrice(draft.price);
    if (below === null) return null;
    condition = { kind: "price", below };
  }
  return {
    botId,
    title: draft.title.trim(),
    url: draft.url.trim(),
    condition,
    intervalMinutes: draft.intervalMinutes,
  };
}

export type TrackingFailure =
  | "errDenied"
  | "errLimit"
  | "errBusy"
  | "errNotFound"
  | "errFailed"
  | "unavailable";

export function classifyTrackingError(error: unknown): TrackingFailure {
  const code = error instanceof Error ? error.message : "";
  if (code === "SONG_TRACKING_DENIED") return "errDenied";
  if (code === "SONG_TRACKING_LIMIT") return "errLimit";
  if (code === "SONG_TRACKING_BUSY") return "errBusy";
  if (code === "SONG_TRACKING_NOT_FOUND") return "errNotFound";
  if (code === "SONG_TRACKING_UNAVAILABLE") return "unavailable";
  return "errFailed";
}

/** The standing label key: checking wins over needs-sign-in, which wins over paused or active. */
export function trackingStateKey(
  tracking: Pick<SongTracking, "status" | "checking" | "needsSignIn">,
): "stateChecking" | "needsSignIn" | "statePaused" | "stateActive" {
  if (tracking.checking) return "stateChecking";
  if (tracking.needsSignIn) return "needsSignIn";
  return tracking.status === "paused" ? "statePaused" : "stateActive";
}

export function intervalLabelKey(minutes: number): `int_${IntervalChoice}` | null {
  return (INTERVAL_CHOICES as readonly number[]).includes(minutes)
    ? (`int_${minutes}` as `int_${IntervalChoice}`)
    : null;
}
