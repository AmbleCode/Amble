/**
 * Maps whatever a download threw to one stable code and a redacted detail for the log.
 * Electron wraps main-process errors as "Error invoking remote method '…': Error: CODE", so
 * codes are found anywhere in the message rather than by equality.
 */

/** Carries a code (and a log-only detail) across a boundary that has no typed errors. */
export class DownloadFailure extends Error {
  readonly detail: string | undefined;
  constructor(code: string, detail?: string) {
    super(code);
    this.name = "DownloadFailure";
    this.detail = detail;
  }
}

export interface ClassifiedDownloadFailure {
  code: string;
  /** Redacted, bounded text for the log only. Never shown and never carries a path or token. */
  detail: string;
}

const CODE_PATTERN = /\bDOWNLOAD_[A-Z][A-Z_]*\b/g;
/** Codes a host or the desktop save owner is expected to produce, in the order they are trusted. */
const KNOWN_CODES = new Set([
  "DOWNLOAD_SESSION_LIMIT",
  "DOWNLOAD_HOST_UPDATE_REQUIRED",
  "DOWNLOAD_CLIENT_UPDATE_REQUIRED",
  "DOWNLOAD_BROWSER_LIMIT",
  "DOWNLOAD_DENIED",
  "DOWNLOAD_CHANGED",
  "DOWNLOAD_INTEGRITY_FAILED",
  "DOWNLOAD_HTTP_FAILED",
  "DOWNLOAD_LIMIT",
  "DOWNLOAD_FAILED",
  "DOWNLOAD_SAVE_FAILED",
  "DOWNLOAD_DISK_FULL",
  "DOWNLOAD_DESTINATION_DENIED",
  "DOWNLOAD_DESTINATION_BUSY",
  "DOWNLOAD_DESTINATION_INVALID",
  "DOWNLOAD_DESTINATION_MISSING",
  "DOWNLOAD_NETWORK",
  "DOWNLOAD_TIMEOUT",
  "DOWNLOAD_HOST_ERROR",
  "DOWNLOAD_FILE_MISSING",
]);

/** Host error text and OS error names, checked in this order. */
const PATTERNS: Array<[RegExp, string]> = [
  [
    /\b(ENOSPC|EDQUOT|EFBIG)\b|no space left|disk (is )?full|not enough space/i,
    "DOWNLOAD_DISK_FULL",
  ],
  [
    /\b(EACCES|EPERM|EROFS)\b|permission denied|operation not permitted|access is denied/i,
    "DOWNLOAD_DESTINATION_DENIED",
  ],
  [/\b(EBUSY|ETXTBSY)\b|resource busy|being used by another process/i, "DOWNLOAD_DESTINATION_BUSY"],
  [/\b(ENAMETOOLONG|ENOTDIR|EISDIR)\b|name too long/i, "DOWNLOAD_DESTINATION_INVALID"],
  [/\b(ETIMEDOUT|ESOCKETTIMEDOUT)\b|timed out|timeout/i, "DOWNLOAD_TIMEOUT"],
  [
    /\b(ECONNRESET|ECONNREFUSED|ECONNABORTED|EPIPE|ENOTFOUND|EAI_AGAIN|ENETUNREACH|EHOSTUNREACH|ENETDOWN)\b|network|socket|websocket|disconnect|connection (was )?(closed|lost|reset)|not connected|offline|fetch failed/i,
    "DOWNLOAD_NETWORK",
  ],
  [/\bENOENT\b|no such file/i, "DOWNLOAD_DESTINATION_MISSING"],
];

export function redactDownloadDetail(text: string): string {
  return text
    .replace(/https?:\/\/\S+/gi, "<url>")
    .replace(/([?&](?:token|authorization|key)=)[^&\s]+/gi, "$1<redacted>")
    .replace(/\b(Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi, "$1 <redacted>")
    .replace(/[A-Za-z]:[\\/]+Users[\\/]+[^\\/\s'"]+/gi, "<home>")
    .replace(/\/(?:Users|home)\/[^/\s'"]+/g, "<home>")
    .replace(/\b[A-Za-z0-9+/_-]{40,}={0,2}/g, "<redacted>")
    .slice(0, 300);
}

function describe(error: unknown): string {
  if (error instanceof DownloadFailure && error.detail) return error.detail;
  if (error instanceof Error) {
    const code = (error as { code?: unknown }).code;
    return `${typeof code === "string" ? `${code} ` : ""}${error.name}: ${error.message}`;
  }
  return typeof error === "string" ? error : "non-error value";
}

export function classifyDownloadFailure(error: unknown): ClassifiedDownloadFailure {
  const raw = describe(error);
  const detail = redactDownloadDetail(raw);
  let message = typeof error === "string" ? error : "";
  if (error instanceof Error) message = error.message;
  // Specific codes beat the generic wrapper code that the desktop bridge may also name.
  const named = [...message.matchAll(CODE_PATTERN)]
    .map((match) => match[0])
    .filter((code) => KNOWN_CODES.has(code));
  const specific = named.find(
    (code) => code !== "DOWNLOAD_SAVE_FAILED" && code !== "DOWNLOAD_FAILED",
  );
  if (specific) return { code: specific, detail };
  const searchable = `${error instanceof Error ? ((error as { code?: unknown }).code ?? "") : ""} ${message}`;
  for (const [pattern, code] of PATTERNS) if (pattern.test(searchable)) return { code, detail };
  if (named[0]) return { code: named[0], detail };
  return { code: "DOWNLOAD_FAILED", detail };
}
