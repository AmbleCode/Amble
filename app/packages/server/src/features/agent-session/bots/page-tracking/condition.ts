/**
 * The three Tracking conditions (`change`, `contains`, `price`) and the page text rules around them.
 *
 * Portions Copyright (c) 2026 OpenFuse contributors (MIT; see `./upstream/LICENSE`).
 * The decision order is:
 *
 * - the page text is whitespace-collapsed before it is hashed or searched;
 * - `change` matches when an earlier hash exists and the hash differs; a change in relative times only
 *   ("3 minutes ago") is quiet; a first check is a baseline;
 * - `contains` collapses the wanted text the same way, ignores case, and alerts on the rising edge
 *   (it matched now and did not match at the last check);
 * - `price` alerts on the rising edge of any `$` or `USD` amount below the threshold, with any space,
 *   tab, line break or non-breaking space between the sign and the number.
 *
 * Page text is masked for credential-shaped strings before anything is hashed, compared or kept.
 * No network, storage, timer or authority here.
 */
import type { SongTrackingCondition, SongTrackingOutcome } from "@getpaseo/protocol/song-tracking";
import { SONG_TRACKING_SUMMARY_MAX } from "@getpaseo/protocol/song-tracking";
import { maskCredentials } from "../run-audit/redact.js";
import {
  compareTrackedPage,
  TRACKED_PAGE_KEPT_LINES,
  TRACKED_PAGE_MAX_CHARS,
  type TrackedPageState,
} from "./compare.js";

const collapse = (text: string) => text.replace(/\s+/g, " ").trim();

function describeChange(compared: { summary: string; count?: string | number }, masked: string) {
  if (!compared.summary) return collapse(masked);
  return compared.count ? `${compared.count}\n${compared.summary}` : compared.summary;
}

/** True when some `$` or `USD` amount on the page is below the threshold. */
export function matchesPrice(text: string, threshold: number): boolean {
  const matches = [...text.matchAll(/(?:\$|USD)\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)/g)];
  return matches.some((m) => Number(m[1]!.replace(/,/g, "")) < threshold);
}

export function matchesContains(text: string, wanted: string): boolean {
  return text.toLowerCase().includes(collapse(wanted).toLowerCase());
}

const EXTRA_SECRET_PATTERNS: readonly RegExp[] = [
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY-----|$)/g,
  /\b(?:set-cookie|cookie|session(?:id)?|sid|csrf[_-]?token)\b(\s*[:=]\s*)[^\s;]{8,}/gi,
  // A long unbroken run is a key or token, not prose.
  /\b[A-Za-z0-9_-]{40,}\b/g,
  /\b[0-9a-f]{32,}\b/gi,
];

/** Mask credential-shaped text. Applied to every page text before it is hashed, compared or kept. */
export function maskPageText(text: string): string {
  let out = maskCredentials(text);
  for (const pattern of EXTRA_SECRET_PATTERNS) out = out.replace(pattern, "[redacted]");
  return out;
}

/**
 * A short masked excerpt for a result or a note: spaces collapsed, one line per source line, cut at
 * `max`. Never the whole page.
 */
export function boundedExcerpt(text: string, max = SONG_TRACKING_SUMMARY_MAX): string {
  const clean = maskPageText(text).split(/\r?\n/).map(collapse).filter(Boolean).join("\n");
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

const LOGIN_PATH =
  /(?:^|[/_.-])(?:log-?in|sign-?in|sso|auth(?:enticate|orize)?|session\/new)(?:$|[/_.?-])/i;

/**
 * True when the text and address look like a sign-in page rather than the page asked for: the
 * address moved to a login path the asked-for address did not have, or a short page asks for a
 * password and a sign-in. A wrong "needs sign-in" costs the Owner one tap; a wrong "no change"
 * for a login wall would hide the page, so this errs toward Needs sign-in.
 */
export function looksLikeLoginWall(text: string, requestedUrl: string, finalUrl: string): boolean {
  try {
    const wanted = new URL(requestedUrl);
    const landed = new URL(finalUrl);
    if (
      LOGIN_PATH.test(landed.pathname + landed.search) &&
      !LOGIN_PATH.test(wanted.pathname + wanted.search)
    )
      return true;
  } catch {
    // An unreadable address is not evidence either way.
  }
  const flat = collapse(text);
  return (
    flat.length < 3000 && /\bpassword\b/i.test(flat) && /\b(?:sign[ -]?in|log[ -]?in)\b/i.test(flat)
  );
}

/** What a check keeps between runs, besides the digests: only what the next check needs. */
export interface TrackingMemory {
  /** Digest of the whole masked page text at the last committed check. */
  lastHash: string | null;
  /** Whether a `contains` or `price` condition held at the last committed check. */
  matched: boolean;
  /** For `change` only: digests and at most 200 masked lines. */
  page: TrackedPageState | null;
}

export interface CheckDecision {
  outcome: Extract<
    SongTrackingOutcome,
    "baseline" | "unchanged" | "quiet" | "matched" | "still_matched" | "not_matched"
  >;
  shouldNotify: boolean;
  /** Bounded masked description of the change or match; empty when there is nothing to say. */
  summary: string;
  memory: TrackingMemory;
  truncated: boolean;
}

/** One check's decision. `pageText` is raw reader text; masking happens here. */
export function decideCheck(
  condition: SongTrackingCondition,
  memory: TrackingMemory,
  pageText: string,
): CheckDecision {
  const truncated = pageText.length > TRACKED_PAGE_MAX_CHARS;
  const masked = maskPageText(truncated ? pageText.slice(0, TRACKED_PAGE_MAX_CHARS) : pageText);
  if (condition.kind === "change") {
    const compared = compareTrackedPage(memory.page, masked, { maxLines: TRACKED_PAGE_KEPT_LINES });
    const next: TrackingMemory = {
      lastHash: compared.state.hash,
      matched: compared.change === "changed",
      page: compared.state,
    };
    if (compared.change === "baseline")
      return { outcome: "baseline", shouldNotify: false, summary: "", memory: next, truncated };
    if (compared.change === "unchanged" || compared.change === "quiet")
      return {
        outcome: compared.change,
        shouldNotify: false,
        summary: "",
        memory: next,
        truncated,
      };
    // When the change is past the saved lines the alert quotes the page instead.
    const described = describeChange(compared, masked);
    return {
      outcome: "matched",
      shouldNotify: true,
      summary: boundedExcerpt(described),
      memory: next,
      truncated,
    };
  }
  const text = collapse(masked);
  const matched =
    condition.kind === "contains"
      ? matchesContains(text, condition.text)
      : matchesPrice(text, condition.below);
  const next: TrackingMemory = { lastHash: null, matched, page: null };
  if (!matched)
    return { outcome: "not_matched", shouldNotify: false, summary: "", memory: next, truncated };
  // Rising edge only: a condition that stays true is not a new event.
  return memory.matched
    ? {
        outcome: "still_matched",
        shouldNotify: false,
        summary: boundedExcerpt(text, 240),
        memory: next,
        truncated,
      }
    : {
        outcome: "matched",
        shouldNotify: true,
        summary: boundedExcerpt(excerptAround(text, condition), 240),
        memory: next,
        truncated,
      };
}

/** For `contains`, the text around the match; otherwise the start of the page (240 characters). */
function excerptAround(text: string, condition: SongTrackingCondition): string {
  if (condition.kind !== "contains") return text;
  const at = text.toLowerCase().indexOf(collapse(condition.text).toLowerCase());
  return at <= 80 ? text : `…${text.slice(at - 80)}`;
}
