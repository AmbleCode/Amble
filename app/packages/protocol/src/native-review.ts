import { z } from "zod";

/** Qualified native targets only; custom instructions, path and PR scopes are separate. */
export const NativeReviewTargetSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("uncommittedChanges") }).strict(),
  z
    .object({
      type: z.literal("baseBranch"),
      branch: z
        .string()
        .min(1)
        .max(240)
        .regex(/^[A-Za-z0-9_][A-Za-z0-9_./-]*$/)
        .refine(
          (value) =>
            !value.includes("..") &&
            !value.includes("//") &&
            !value.endsWith("/") &&
            !value.endsWith(".lock"),
        ),
    })
    .strict(),
  z
    .object({ type: z.literal("commit"), sha: z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/) })
    .strict(),
]);
export type NativeReviewTarget = z.infer<typeof NativeReviewTargetSchema>;
