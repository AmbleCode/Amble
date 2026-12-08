import { classifyProviderAccountFailure } from "../account-switching/index.js";

/** Rolling output tail kept so a crash can be explained after startup has finished. */
export const OPENCODE_OUTPUT_TAIL_CAP = 8192;

/** Only output close to the exit is considered, so stale benign lines are not blamed. */
const RECENT_WINDOW = 2048;

export function appendOutputTail(current: string, chunk: string): string {
  const next = current + chunk;
  return next.length > OPENCODE_OUTPUT_TAIL_CAP ? next.slice(-OPENCODE_OUTPUT_TAIL_CAP) : next;
}

/**
 * Returns the last output line that is an account/key failure (expired key, quota,
 * rate limit), with long token-like strings redacted. Other output is never returned,
 * so unrelated stderr cannot trigger an account switch or leak a credential.
 */
export function openCodeExitAccountDiagnostic(tail: string): string | undefined {
  const lines = tail.slice(-RECENT_WINDOW).split(/\r?\n/).toReversed();
  for (const line of lines) {
    const text = line.trim();
    if (!text || !classifyProviderAccountFailure(text)) continue;
    return text
      .replace(/\b(bearer|basic)\s+\S+/gi, "$1 [redacted]")
      .replace(/\b(?:sk|key|tok|pk)[-_][A-Za-z0-9_.-]{6,}/gi, "[redacted]")
      .replace(/\b(?:api[_-]?key|token|secret|password)\s*[=:]\s*\S+/gi, "[redacted]")
      .replace(/[A-Za-z]+:\/\/\S+/g, "[url]")
      .replace(/[A-Za-z0-9_./+=-]{20,}/g, "[redacted]")
      .slice(0, 300);
  }
  return undefined;
}

export class OpenCodeServerExitError extends Error {
  constructor(
    message: string,
    readonly diagnostic?: string,
  ) {
    super(message);
    this.name = "OpenCodeServerExitError";
  }
}
