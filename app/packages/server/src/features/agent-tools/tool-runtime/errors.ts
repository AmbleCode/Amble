export class InstallError extends Error {
  constructor(
    readonly code: string,
    readonly reason?: string,
  ) {
    super(code);
    this.name = "ToolRuntimeError";
  }
}

// Only fixed machine codes leave the private installer output. Never retain a
// process message, URL, path or environment value as a diagnostic reason.
const reasons = new Set([
  "ENOSPC",
  "EDQUOT",
  "EACCES",
  "EPERM",
  "EBUSY",
  "ETXTBSY",
  "ENOENT",
  "ENOTFOUND",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "ECONNRESET",
  "ENETUNREACH",
  "EHOSTUNREACH",
  "ETIMEDOUT",
  "ESOCKETTIMEDOUT",
  "UND_ERR_CONNECT_TIMEOUT",
  "UND_ERR_HEADERS_TIMEOUT",
  "UND_ERR_BODY_TIMEOUT",
  "CERT_HAS_EXPIRED",
  "DEPTH_ZERO_SELF_SIGNED_CERT",
  "SELF_SIGNED_CERT_IN_CHAIN",
  "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
  "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
  "ERR_TLS_CERT_ALTNAME_INVALID",
  "EINTEGRITY",
  "EBADPLATFORM",
  "EBADENGINE",
  "E404",
  "E401",
  "E403",
  "E407",
  "E429",
  "E500",
  "E502",
  "E503",
  "E504",
  "ERESOLVE",
  "EUSAGE",
]);

export function installFailureReason(error: unknown, depth = 0): string | undefined {
  if (!error || typeof error !== "object" || depth > 4) return undefined;
  const value = error as { code?: unknown; name?: unknown; cause?: unknown };
  if (typeof value.code === "string" && reasons.has(value.code)) return value.code;
  if (value.name === "TimeoutError") return "ETIMEDOUT";
  return installFailureReason(value.cause, depth + 1);
}

export function npmFailureReason(line: string): string | undefined {
  const code = line.match(/^npm (?:error|ERR!) code ([A-Z][A-Z0-9_]+)\s*$/)?.[1];
  return code && reasons.has(code) ? code : undefined;
}
