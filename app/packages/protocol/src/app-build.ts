import { z } from "zod";

/** Existing agent labels carry this optional record; no new RPC or permission is introduced. */
export const APP_BUILD_LABEL = "amble.app-build.v1";
export const AppBuildApproachSchema = z.enum(["automatic", "step-by-step"]);
export type AppBuildApproach = z.infer<typeof AppBuildApproachSchema>;

export const AppBuildProgressSchema = z
  .strictObject({
    approach: AppBuildApproachSchema,
    phase: z.enum([
      "planning",
      "building",
      "checking",
      "review",
      "needs-input",
      "ready-for-review",
    ]),
    summary: z.string().trim().min(1).max(500),
    requirements: z
      .array(
        z.strictObject({
          id: z.string().trim().min(1).max(64),
          title: z.string().trim().min(1).max(160),
          status: z.enum(["pending", "implemented", "verified", "blocked"]),
          evidence: z.string().trim().min(1).max(500).optional(),
        }),
      )
      .min(1)
      .max(32),
    checkpoint: z
      .strictObject({
        id: z.string().trim().min(1).max(64),
        nextStep: z.string().trim().min(1).max(500),
      })
      .optional(),
  })
  .superRefine((state, context) => {
    if (new Set(state.requirements.map((item) => item.id)).size !== state.requirements.length)
      context.addIssue({ code: "custom", message: "APP_BUILD_DUPLICATE_REQUIREMENT" });
    if (state.phase === "review" && !state.checkpoint)
      context.addIssue({ code: "custom", message: "APP_BUILD_CHECKPOINT_REQUIRED" });
    if (state.phase !== "review" && state.checkpoint)
      context.addIssue({ code: "custom", message: "APP_BUILD_UNEXPECTED_CHECKPOINT" });
    if (state.requirements.some((item) => item.status === "verified" && !item.evidence))
      context.addIssue({ code: "custom", message: "APP_BUILD_EVIDENCE_REQUIRED" });
    if (
      state.phase === "ready-for-review" &&
      state.requirements.some((item) => item.status !== "verified" || !item.evidence)
    )
      context.addIssue({ code: "custom", message: "APP_BUILD_CHECKS_REQUIRED" });
  });
export type AppBuildProgress = z.infer<typeof AppBuildProgressSchema>;

export const AppBuildRecordSchema = z.strictObject({
  version: z.literal(1),
  revision: z.number().int().nonnegative(),
  state: AppBuildProgressSchema,
});
export type AppBuildRecord = z.infer<typeof AppBuildRecordSchema>;

export function readAppBuildRecord(
  labels: Readonly<Record<string, string>> | null | undefined,
): AppBuildRecord | null {
  const value = labels?.[APP_BUILD_LABEL];
  if (!value || value.length > 32_768) return null;
  try {
    const result = AppBuildRecordSchema.safeParse(JSON.parse(value));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}
