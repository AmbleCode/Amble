import type { ReaderChromeStringKey } from "./strings";

export interface FindStatusInput {
  failed: boolean;
  scanning: boolean;
  progress: { scanned: number; total: number } | null;
  hasQuery: boolean;
  /** 0-based selected match, or -1. */
  current: number;
  total: number;
  limited: boolean;
}

export interface FindStatus {
  key: ReaderChromeStringKey;
  values?: Record<string, number>;
}

/**
 * What the find bar says. A failed scan is its own message and is never worded as "no
 * matches"; "no matches" appears only after a finished scan found nothing.
 */
export function findStatus(input: FindStatusInput): FindStatus | null {
  if (input.failed) return { key: "readerChrome.find.failed" };
  if (input.scanning && input.progress)
    return {
      key: "readerChrome.find.scanning",
      values: { scanned: input.progress.scanned, total: input.progress.total },
    };
  if (input.total > 0)
    return {
      key: input.limited ? "readerChrome.find.countLimited" : "readerChrome.find.count",
      values: { current: Math.max(0, input.current) + 1, total: input.total },
    };
  if (input.hasQuery && !input.scanning) return { key: "readerChrome.find.none" };
  return null;
}
