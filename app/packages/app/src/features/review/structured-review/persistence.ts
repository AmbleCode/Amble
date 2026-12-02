// Adapted by Amble from Paseito 7ae97fcc/018d9cde (Apache-2.0), 2026-10-16.
// Schemas only. The existing review draft store owns all persisted state.
import { z } from "zod";

export const ReplacementSuggestionSchema = z
  .strictObject({
    version: z.literal(1),
    scopeKey: z.string().min(1),
    revision: z.string().min(1),
    fileRevision: z.string().min(1),
    filePath: z.string().min(1),
    side: z.literal("new"),
    startLine: z.number().int().positive(),
    endLine: z.number().int().positive(),
    originalLines: z.array(z.string()).min(1).max(200),
    originalHash: z.string().regex(/^[a-f0-9]{64}$/),
    replacement: z.string().max(64 * 1024),
    note: z.string(),
    bindingAvailable: z.boolean().optional(),
  })
  .refine(
    (value) =>
      value.endLine >= value.startLine &&
      value.endLine - value.startLine + 1 === value.originalLines.length,
  );

export type ReplacementSuggestion = z.infer<typeof ReplacementSuggestionSchema>;

export const ReviewProgressRecordSchema = z.strictObject({
  scopeKey: z.string().min(1),
  revision: z.string().min(1),
  fileRevision: z.string().min(1),
  reviewedAt: z.string().datetime({ offset: true }),
});
export type ReviewProgressRecord = z.infer<typeof ReviewProgressRecordSchema>;
export const ReviewProgressSchema = z.record(
  z.string(),
  z.record(z.string(), ReviewProgressRecordSchema),
);
