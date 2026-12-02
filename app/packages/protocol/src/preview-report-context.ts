import { z } from "zod";

/**
 * Passive facts from an already authorized preview lease. The public reference
 * is NOT a credential, runtime ID, source revision or content/build hash.
 * Development hot reload can change content without replacing the process.
 */
export const PreviewReportContextSchema = z
  .object({
    version: z.literal(1),
    previewSession: z.string().regex(/^[a-f0-9]{32}$/),
    observedAt: z.number().int().nonnegative().max(8_640_000_000_000_000),
    build: z.object({ state: z.literal("unknown") }).strict(),
  })
  .strict();

export type PreviewReportContext = z.infer<typeof PreviewReportContextSchema>;
