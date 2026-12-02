import type { SharedQueueEntry } from "@getpaseo/protocol/shared-queue";

/** Spread over the composer input's props; empty unless a queued request is held for editing. */
export function heldEditInputOverrides(
  entry: Pick<SharedQueueEntry, "attachmentCount"> | undefined,
  hasExternalContent: boolean,
): { hasExternalContent?: boolean; onQueue?: undefined } {
  if (!entry) return {};
  return {
    hasExternalContent: hasExternalContent || entry.attachmentCount > 0,
    // A held edit saves through submit; queueing a copy would drop its host files.
    onQueue: undefined,
  };
}
