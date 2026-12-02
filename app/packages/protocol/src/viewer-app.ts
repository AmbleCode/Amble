import { z } from "zod";
const Base = {
  type: z.literal("preview.viewer-app.request"),
  requestId: z.string(),
  workspaceId: z.string().min(1).max(200),
  includeBuildVersions: z.literal(true).optional(),
};
export const ViewerAppRequestSchema = z.discriminatedUnion("operation", [
  z.object({ ...Base, operation: z.literal("get") }).strict(),
  z
    .object({
      ...Base,
      operation: z.literal("select"),
      scriptName: z.string().min(1).max(200),
      expectedScriptName: z.string().min(1).max(200).nullable(),
    })
    .strict(),
]);
export type ViewerAppRequest = z.infer<typeof ViewerAppRequestSchema>;
export type ViewerAppOperation =
  | Omit<Extract<ViewerAppRequest, { operation: "get" }>, "type" | "requestId">
  | Omit<Extract<ViewerAppRequest, { operation: "select" }>, "type" | "requestId">;
export const ViewerAppResponseSchema = z
  .object({
    type: z.literal("preview.viewer-app.response"),
    payload: z
      .object({
        requestId: z.string(),
        workspaceId: z.string(),
        selected: z.string().nullable(),
        targets: z
          .array(
            z
              .object({
                workspaceId: z.string(),
                scriptName: z.string(),
                title: z.string(),
                publishedBuild: z.literal(true).optional(),
                buildVersion: z
                  .object({
                    appId: z.string().min(1).max(64),
                    releaseId: z.string().min(1).max(112).optional(),
                    createdAt: z.string().datetime().optional(),
                  })
                  .strict()
                  .optional(),
                available: z.boolean(),
              })
              .strict(),
          )
          .max(256),
        viewers: z.number().int().nonnegative().optional(),
      })
      .strict(),
  })
  .strict();
export type ViewerAppResponse = z.infer<typeof ViewerAppResponseSchema>;
