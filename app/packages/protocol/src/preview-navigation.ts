import { z } from "zod";

/** A page within the already admitted app origin, never another URL or host port. */
export const PreviewNavigationPathSchema = z
  .string()
  .min(1)
  .max(4096)
  .regex(/^\/(?!\/)[^\u0000-\u0020\u007f\\]*$/);

export function resolvePreviewNavigationUrl(origin: string, path: string): string {
  const parsed = PreviewNavigationPathSchema.safeParse(path);
  if (!parsed.success) throw new Error("PREVIEW_ACCESS_DENIED");
  const base = new URL(origin);
  const result = new URL(parsed.data, base);
  if (result.origin !== base.origin) throw new Error("PREVIEW_ACCESS_DENIED");
  return result.href;
}
