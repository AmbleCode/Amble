const SAFE_SYSTEM_CODES = new Set([
  "ENOENT",
  "EACCES",
  "EPERM",
  "ENOSPC",
  "EIO",
  "EROFS",
  "EMFILE",
  "ENFILE",
]);

export function whisperDiagnostic(error: unknown, fallback: string): string {
  if (error instanceof Error && /^WHISPER_[A-Z_]{1,72}$/.test(error.message)) return error.message;
  return fallback;
}

function safeCauseCode(error: unknown): string {
  if (error instanceof SyntaxError) return "WHISPER_CAUSE_INVALID_JSON";
  if (
    error &&
    typeof error === "object" &&
    "code" in error &&
    typeof error.code === "string" &&
    SAFE_SYSTEM_CODES.has(error.code)
  ) {
    return `WHISPER_CAUSE_${error.code}`;
  }
  return whisperDiagnostic(error, "WHISPER_CAUSE_REDACTED");
}

/** Preserve a diagnostic cause without retaining raw native paths, output or credentials. */
export function publicWhisperError(error: unknown, diagnostic: string): Error {
  return new Error(diagnostic, { cause: new Error(safeCauseCode(error)) });
}
