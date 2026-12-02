/**
 * Page-change comparison for Bots Tracking.
 *
 * Portions Copyright (c) 2026 OpenFuse contributors (MIT; see `./upstream/LICENSE`):
 * `./upstream/page-diff.ts` is copied unchanged, and the "change" decision is a pure function here.
 *
 * This module only compares two observations of text the caller already read. It makes no network
 * request, owns no storage, timer or listener, and has no authority. The host reader, Owner
 * authorization, scheduling and the run audit belong to the caller (see README.md).
 */
import { createHash } from "node:crypto";
import {
  countPageDiff,
  describePageDiff,
  diffPage,
  pageLines,
  withoutRelativeTimes,
  type PageDiff,
} from "./upstream/page-diff.js";

export { countPageDiff, describePageDiff, diffPage, pageLines, withoutRelativeTimes };
export type { PageDiff };

/** Matches the public page reader's extracted-text bound, so a stored baseline stays bounded. */
export const TRACKED_PAGE_MAX_CHARS = 24_000;

/** What is kept between two checks: two digests and at most 2000 lines of at most 300 characters. */
export interface TrackedPageState {
  hash: string;
  /** Digest of the page text with relative times ("3 minutes ago") blanked out. */
  timelessHash: string;
  lines: string[];
}

export type TrackedPageChange =
  /** No earlier check to compare with: only a baseline is saved. */
  | "baseline"
  | "unchanged"
  /** Only relative times changed, which tick on their own and are not news. */
  | "quiet"
  | "changed";

export interface TrackedPageComparison {
  change: TrackedPageChange;
  /** The state to save for the next check. */
  state: TrackedPageState;
  /** "New / Updated / Removed" lines; empty unless `change` is "changed". */
  summary: string;
  /** For example "3 lines changed (2 new, 1 updated)"; empty unless a line difference was found. */
  count: string;
  diff?: PageDiff;
  /** True when the page text was longer than `TRACKED_PAGE_MAX_CHARS` and was cut before comparing. */
  truncated: boolean;
}

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/** Lines kept per Tracking for the line summary. Fewer than 2000: page content is kept bounded. */
export const TRACKED_PAGE_KEPT_LINES = 200;

export function compareTrackedPage(
  previous: TrackedPageState | null | undefined,
  pageText: string,
  options: { maxLines?: number } = {},
): TrackedPageComparison {
  const truncated = pageText.length > TRACKED_PAGE_MAX_CHARS;
  const raw = truncated ? pageText.slice(0, TRACKED_PAGE_MAX_CHARS) : pageText;
  // Whitespace is collapsed before hashing.
  const text = raw.replace(/\s+/g, " ").trim();
  const hash = sha256(text);
  const state: TrackedPageState = {
    hash,
    timelessHash: sha256(withoutRelativeTimes(text)),
    lines: pageLines(raw, options.maxLines),
  };
  if (!previous) return { change: "baseline", state, summary: "", count: "", truncated };
  if (previous.hash === hash)
    return { change: "unchanged", state, summary: "", count: "", truncated };
  if (previous.timelessHash === state.timelessHash)
    return { change: "quiet", state, summary: "", count: "", truncated };
  const diff = diffPage(previous.lines, state.lines);
  return {
    change: "changed",
    state,
    // Empty when the change is past the saved lines; the caller then quotes the page instead.
    summary: describePageDiff(diff),
    count: countPageDiff(diff),
    diff,
    truncated,
  };
}
