import { z } from "zod";

function isNavigablePath(value: string): boolean {
  if (!value.startsWith("/") || value.startsWith("//")) return false;
  return Array.from(value.slice(1)).every((character) => {
    const code = character.charCodeAt(0);
    return code > 0x20 && code !== 0x7f && character !== "\\";
  });
}

/** A page within the already admitted app origin, never another URL or host port. */
export const PreviewNavigationPathSchema = z.string().min(1).max(4096).refine(isNavigablePath);

export function resolvePreviewNavigationUrl(origin: string, path: string): string {
  const parsed = PreviewNavigationPathSchema.safeParse(path);
  if (!parsed.success) throw new Error("PREVIEW_ACCESS_DENIED");
  const base = new URL(origin);
  const result = new URL(parsed.data, base);
  if (result.origin !== base.origin) throw new Error("PREVIEW_ACCESS_DENIED");
  return result.href;
}
