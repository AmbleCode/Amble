import type { DraftRecord } from "./state";

/** Refresh only the moved composer; a newer local edit always keeps ownership. */
export function mergeHandoffDraftRecord(
  drafts: Record<string, DraftRecord>,
  key: string,
  incoming: DraftRecord,
): Record<string, DraftRecord> {
  const current = drafts[key];
  if (
    current &&
    (current.updatedAt > incoming.updatedAt ||
      (current.updatedAt === incoming.updatedAt && current.version >= incoming.version))
  )
    return drafts;
  return { ...drafts, [key]: incoming };
}
