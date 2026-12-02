/** UTF-16 code units (JavaScript string length, not bytes) copied at most; larger text is cut and reported as truncated. */
export const COPY_LIMIT_CHARS = 1_048_576;

export type CopyOutcome =
  | { status: "copied"; length: number }
  | { status: "truncated"; length: number; limit: number }
  | { status: "empty" }
  | { status: "failed" };

export interface CopyDeps {
  write?: (text: string) => Promise<void>;
  limit?: number;
}

/** A caller limit becomes a finite integer of at least 1, defaulting to COPY_LIMIT_CHARS. */
export function resolveCopyLimit(limit: number | undefined): number {
  return limit !== undefined && Number.isFinite(limit)
    ? Math.max(1, Math.floor(limit))
    : COPY_LIMIT_CHARS;
}

/** Cut `text` to `limit` units without splitting a surrogate pair. */
export function boundCopyText(
  text: string,
  limit: number = COPY_LIMIT_CHARS,
): { text: string; truncated: boolean } {
  const cap = resolveCopyLimit(limit);
  if (text.length <= cap) return { text, truncated: false };
  let end = cap;
  const code = text.charCodeAt(end - 1);
  if (code >= 0xd800 && code <= 0xdbff) end -= 1;
  return { text: text.slice(0, end), truncated: true };
}

// Loaded on first use so importing this module never touches the clipboard owner.
async function writeThroughClipboardOwner(text: string): Promise<void> {
  const { copyToClipboard } = await import("@/utils/copy-to-clipboard");
  await copyToClipboard(text);
}

/**
 * Copy reader text through the existing clipboard owner. The outcome says exactly what
 * happened: nothing to copy, the whole text, a cut-down prefix, or a failed write.
 */
export async function copyReaderText(text: string, deps: CopyDeps = {}): Promise<CopyOutcome> {
  if (!text) return { status: "empty" };
  const limit = resolveCopyLimit(deps.limit);
  const bounded = boundCopyText(text, limit);
  try {
    await (deps.write ?? writeThroughClipboardOwner)(bounded.text);
  } catch {
    return { status: "failed" };
  }
  return bounded.truncated
    ? { status: "truncated", length: bounded.text.length, limit }
    : { status: "copied", length: bounded.text.length };
}

/** Translation key (see strings.ts) announcing an outcome. */
export function copyOutcomeKey(outcome: CopyOutcome): string {
  switch (outcome.status) {
    case "copied":
      return "readerChrome.copy.copied";
    case "truncated":
      return "readerChrome.copy.truncated";
    case "empty":
      return "readerChrome.copy.empty";
    case "failed":
      return "readerChrome.copy.failed";
  }
}
