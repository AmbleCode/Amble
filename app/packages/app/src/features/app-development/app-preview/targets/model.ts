import { z } from "zod";

export const PreviewViewportSchema = z.discriminatedUnion("mode", [
  z.strictObject({ mode: z.literal("responsive") }),
  z.strictObject({
    mode: z.literal("fixed"),
    width: z.number().int().min(160).max(3840),
    height: z.number().int().min(160).max(3840),
  }),
]);

export function previewProjectKey(serverId: string, projectId: string) {
  return JSON.stringify([serverId, projectId]);
}
