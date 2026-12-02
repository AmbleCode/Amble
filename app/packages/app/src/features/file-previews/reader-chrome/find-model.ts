import {
  foldQuery,
  foldText,
  foldTextSliced,
  originalRange,
  type FoldedText,
  type FoldSlicing,
} from "./text-fold";

/** Hard cap on results kept per search; the UI shows `limited` as "1000+". */
export const FIND_LIMIT = 1000;
/** Longest query accepted; longer input is cut, never rejected. */
export const FIND_QUERY_MAX = 256;
/** Time budget of one work slice; checked every 256 characters inside a block. */
export const FIND_SLICE_MS = 8;
/** Longest block searched. A longer block is searched up to this many characters. */
export const FIND_BLOCK_MAX = 2_097_152;
/** Blocks up to this length fold synchronously (cheaper than slicing). */
export const FIND_SYNC_BLOCK = 4096;

/** A match inside one searchable block. `start`/`end` are offsets in the original text. */
export interface FindMatch {
  itemIndex: number;
  itemId: string;
  start: number;
  end: number;
  /** Position in the whole result list (0-based). */
  ordinal: number;
}

export interface FindSource {
  count: number;
  id(index: number): string;
  /** Text of one block. May read lazily; a rejection fails the scan. */
  read(index: number): string | Promise<string>;
}

export interface FindScanOptions {
  limit?: number;
  signal?: AbortSignal;
  sliceMs?: number;
  now?: () => number;
  /** Replaceable for tests; default is a macrotask yield. */
  yieldToHost?: () => Promise<void>;
  onProgress?: (scanned: number, total: number) => void;
}

export interface FindScanResult {
  matches: FindMatch[];
  /** The result list stopped at the limit; more matches may exist. */
  limited: boolean;
  /** At least one block was longer than FIND_BLOCK_MAX and was searched only in part. */
  truncated: boolean;
  scanned: number;
  total: number;
  /** The scan stopped early because its signal aborted. Matches found so far are kept. */
  cancelled: boolean;
}

export function normalizeFindQuery(query: string): string {
  return query.length > FIND_QUERY_MAX ? query.slice(0, FIND_QUERY_MAX) : query;
}

/** A caller limit becomes a finite, non-negative integer no larger than FIND_LIMIT. */
export function clampFindLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return FIND_LIMIT;
  return Math.min(FIND_LIMIT, Math.max(0, Math.floor(limit)));
}

function rangesInFold(
  fold: FoldedText,
  needle: string,
  limit: number,
): { start: number; end: number }[] {
  const ranges: { start: number; end: number }[] = [];
  let from = 0;
  while (ranges.length < limit) {
    const at = fold.folded.indexOf(needle, from);
    if (at < 0) break;
    const range = originalRange(fold, at, at + needle.length);
    if (range) ranges.push(range);
    from = at + needle.length;
  }
  return ranges;
}

/** Non-overlapping matches of `query` in `text`, as original-string ranges. Synchronous. */
export function findInText(
  text: string,
  query: string,
  limit?: number,
): { start: number; end: number }[] {
  const cap = clampFindLimit(limit);
  const needle = foldQuery(normalizeFindQuery(query));
  if (!needle || cap <= 0) return [];
  return rangesInFold(
    foldText(text.length > FIND_BLOCK_MAX ? text.slice(0, FIND_BLOCK_MAX) : text),
    needle,
    cap,
  );
}

const defaultYield = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * Search a source block by block. It checks its signal between blocks and every 256
 * characters inside long blocks, yields to the host whenever a slice has used `sliceMs`,
 * and stops after the (clamped) limit. Short blocks fold synchronously; a block longer
 * than FIND_BLOCK_MAX is searched in part and reported through `truncated`.
 * A rejected `read` rejects the scan; the caller shows a failed state.
 */
export async function scanSource(
  source: FindSource,
  query: string,
  options: FindScanOptions = {},
): Promise<FindScanResult> {
  const limit = clampFindLimit(options.limit);
  const now = options.now ?? (() => Date.now());
  const pause = options.yieldToHost ?? defaultYield;
  const budget = options.sliceMs ?? FIND_SLICE_MS;
  const result: FindScanResult = {
    matches: [],
    limited: false,
    truncated: false,
    scanned: 0,
    total: source.count,
    cancelled: false,
  };
  const needle = foldQuery(normalizeFindQuery(query));
  if (!needle || limit <= 0) return result;
  let sliceStart = now();
  const slicing: FoldSlicing = {
    shouldYield: () => now() - sliceStart >= budget,
    yieldToHost: async () => {
      await pause();
      sliceStart = now();
    },
    aborted: () => options.signal?.aborted === true,
  };
  for (let index = 0; index < source.count; index += 1) {
    if (options.signal?.aborted) return { ...result, cancelled: true };
    let text = await source.read(index);
    if (options.signal?.aborted) return { ...result, cancelled: true };
    if (text.length > FIND_BLOCK_MAX) {
      text = text.slice(0, FIND_BLOCK_MAX);
      result.truncated = true;
    }
    const fold =
      text.length <= FIND_SYNC_BLOCK ? foldText(text) : await foldTextSliced(text, slicing);
    if (!fold) return { ...result, cancelled: true };
    const room = limit - result.matches.length;
    const ranges = rangesInFold(fold, needle, room + 1);
    const id = source.id(index);
    for (const range of ranges.slice(0, room)) {
      result.matches.push({
        itemIndex: index,
        itemId: id,
        start: range.start,
        end: range.end,
        ordinal: result.matches.length,
      });
    }
    result.scanned = index + 1;
    options.onProgress?.(result.scanned, result.total);
    if (ranges.length > room) {
      result.limited = true;
      return result;
    }
    if (slicing.shouldYield()) await slicing.yieldToHost();
  }
  return result;
}

export function scanTexts(
  items: readonly { id: string; text: string }[],
  query: string,
  options?: FindScanOptions,
): Promise<FindScanResult> {
  return scanSource(
    { count: items.length, id: (i) => items[i].id, read: (i) => items[i].text },
    query,
    options,
  );
}

/** Next or previous ordinal with wrap-around; -1 when there is nothing to step through. */
export function stepMatch(current: number, total: number, direction: 1 | -1): number {
  if (total <= 0) return -1;
  if (current < 0 || current >= total) return direction === 1 ? 0 : total - 1;
  return (current + direction + total) % total;
}

/** Keep a selected ordinal when the result list is unchanged in size; clamp when it shrank. */
export function retainOrdinal(previous: number, total: number): number {
  if (total <= 0) return -1;
  if (previous < 0) return 0;
  return Math.min(previous, total - 1);
}

/** Matches of one block, in order, for in-text marks. */
export function matchesForItem(matches: readonly FindMatch[], itemIndex: number): FindMatch[] {
  return matches.filter((match) => match.itemIndex === itemIndex);
}

/** A short excerpt around a match, cut on code point boundaries. */
export function matchSnippet(
  text: string,
  match: Pick<FindMatch, "start" | "end">,
  radius = 40,
): { text: string; matchStart: number; matchLength: number } {
  let from = Math.max(0, match.start - radius);
  let to = Math.min(text.length, match.end + radius);
  if (from > 0 && isLowSurrogate(text.charCodeAt(from))) from -= 1;
  if (to < text.length && isLowSurrogate(text.charCodeAt(to))) to += 1;
  const prefix = from > 0 ? "…" : "";
  const suffix = to < text.length ? "…" : "";
  return {
    // One-for-one whitespace replacement keeps `matchStart` valid.
    text: `${prefix}${text.slice(from, to).replace(/\s/g, " ")}${suffix}`,
    matchStart: prefix.length + (match.start - from),
    matchLength: match.end - match.start,
  };
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}
