import { z } from "zod";

export const AUTOMATIC_KEY_SELECTION_LABEL = "amble.keys.selection";
export const AutomaticKeySelectionSchema = z
  .record(z.string().min(1).max(200), z.array(z.string().min(1).max(200)).max(100))
  .refine((value) => Object.keys(value).length <= 100);
export type AutomaticKeySelection = z.infer<typeof AutomaticKeySelectionSchema>;

/** Missing metadata preserves legacy pools. Invalid metadata never broadens a saved pool. */
export function getAutomaticKeySelection(
  labels: Record<string, unknown> | null | undefined,
): AutomaticKeySelection | null | undefined {
  const value = labels?.[AUTOMATIC_KEY_SELECTION_LABEL];
  if (value === undefined) return undefined;
  if (typeof value !== "string" || value.length > 100_000) return null;
  try {
    const parsed = AutomaticKeySelectionSchema.safeParse(JSON.parse(value));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Membership only narrows the caller's eligible, same-service providers. */
export function selectAutomaticKeys<T extends { id: string }>(
  keys: readonly T[],
  source: string,
  selection: AutomaticKeySelection | null | undefined,
): T[] {
  if (selection === null) return [];
  const ids = selection && Object.hasOwn(selection, source) ? selection[source] : undefined;
  return ids ? keys.filter((key) => ids.includes(key.id)) : [...keys];
}
