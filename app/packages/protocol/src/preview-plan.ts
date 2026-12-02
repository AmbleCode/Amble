import { z } from "zod";

export const PreviewPlanSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("ready"),
    scripts: z.object({
      preview: z.object({
        type: z.literal("service"),
        command: z.string(),
        port: z.number().int(),
      }),
      backend: z
        .object({
          type: z.literal("service"),
          command: z.string(),
          port: z.number().int().optional(),
        })
        .optional(),
    }),
  }),
  z.object({ status: z.literal("manual"), reason: z.string() }),
]);
