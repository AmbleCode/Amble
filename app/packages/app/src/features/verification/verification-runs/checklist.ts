import {
  ReviewCheckReceiptSchema,
  type ReviewCheckReceipt,
} from "@getpaseo/protocol/project-review";
/** Exported/saved observations never acquire current-source authority from persistence. */
export function historicalVerificationChecklist(
  values: readonly ReviewCheckReceipt[],
): ReviewCheckReceipt[] {
  return values.slice(0, 20).flatMap((value) => {
    const parsed = ReviewCheckReceiptSchema.safeParse(value);
    return parsed.success ? [{ ...parsed.data, freshness: "unknown" as const }] : [];
  });
}
