/**
 * True when an OpenAI-protocol speech address is OpenAI's own service: unset, or
 * `api.openai.com`. Any other value names an OpenAI-compatible server.
 */
export function isOfficialOpenAiBaseUrl(url: string | undefined): boolean {
  const trimmed = url?.trim();
  if (!trimmed) return true;
  try {
    return new URL(trimmed).hostname.toLowerCase() === "api.openai.com";
  } catch {
    return false;
  }
}
