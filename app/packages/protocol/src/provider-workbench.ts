import { z } from "zod";
import { NativeReviewTargetSchema } from "./native-review.js";

const RelativePath = z
  .string()
  .min(1)
  .max(1024)
  .refine(
    (value) =>
      !value.startsWith("/") &&
      !value.includes("\\") &&
      !value.includes(":") &&
      !value.split("/").some((part) => part === ".." || part === "." || !part) &&
      !Array.from(value).some(
        (character) => character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
      ),
  );
export const NativeReviewSourceSchema = z.object({
  revision: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/),
  branch: z.string().max(240).nullable(),
  files: z
    .array(z.object({ path: RelativePath, revision: z.string().regex(/^[a-f0-9]{64}$/) }))
    .max(1000),
});
export type NativeReviewSource = z.infer<typeof NativeReviewSourceSchema>;
export const NativeReviewReportSchema = z.object({
  version: z.literal(1),
  id: z.string().min(1).max(200),
  sessionId: z.string().min(1).max(200),
  provider: z.enum(["codex", "claude"]),
  target: NativeReviewTargetSchema,
  source: NativeReviewSourceSchema.optional(),
  startedAt: z.string().max(60),
  completedAt: z.string().max(60).optional(),
  state: z.enum(["running", "reported", "unstructured", "unavailable"]),
  findings: z
    .array(
      z.object({
        id: z.string().max(240),
        path: RelativePath,
        line: z.number().int().min(1).max(10_000_000).optional(),
        endLine: z.number().int().min(1).max(10_000_000).optional(),
        summary: z.string().min(1).max(2000),
        detail: z.string().max(6000),
        severity: z.enum(["critical", "high", "medium", "low", "unknown"]),
        category: z.string().max(100).optional(),
        outcome: z.enum(["fixed", "skipped", "no_change_needed"]).optional(),
      }),
    )
    .max(100),
});
export type NativeReviewReport = z.infer<typeof NativeReviewReportSchema>;
