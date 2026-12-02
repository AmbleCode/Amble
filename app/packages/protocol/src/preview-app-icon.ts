import { z } from "zod";

/** Display bytes only. No path, external URL or project identifier is sent to a viewer. */
export const PreviewAppIconSchema = z
  .object({
    mimeType: z.enum([
      "image/png",
      "image/jpeg",
      "image/webp",
      "image/gif",
      "image/x-icon",
      "image/vnd.microsoft.icon",
    ]),
    data: z
      .string()
      .min(4)
      .max(60000)
      .regex(/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/),
  })
  .strict();
export type PreviewAppIcon = z.infer<typeof PreviewAppIconSchema>;
export const PreviewAppIconResponseSchema = z
  .object({ linked: z.literal(true), appIcon: PreviewAppIconSchema.nullable() })
  .strict();
export const PREVIEW_APP_ICON_RESPONSE_LIMIT = 65536;
