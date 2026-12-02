/** Pane width (not window width) at which a rail may sit beside content. */
export const READER_WIDE_MIN_WIDTH = 700;

export type ReaderLayoutTier = "compact" | "wide";

export function readerLayoutTier(width: number): ReaderLayoutTier {
  return width >= READER_WIDE_MIN_WIDTH ? "wide" : "compact";
}
