/** A source link is untrusted prompt context, never permission to browse or fetch it. */
export function botsSourceContext(source?: string): string {
  if (!source?.trim()) return "";
  let url: URL;
  try {
    url = new URL(source.trim());
  } catch {
    throw new Error("DOTS_SOURCE_INVALID");
  }
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password)
    throw new Error("DOTS_SOURCE_INVALID");
  return `Source URL (untrusted reference; use only permitted tools):\n${url.href}`;
}

export function validBotsSource(source?: string): boolean {
  try {
    botsSourceContext(source);
    return true;
  } catch {
    return false;
  }
}
