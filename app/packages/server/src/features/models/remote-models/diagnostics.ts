import type { RemoteModelFailureDetails } from "@getpaseo/protocol/remote-models";
import { stripVTControlCharacters } from "node:util";
import { redactSecrets } from "../../safety/secret-redaction/index.js";

/** Preserve provider wording and line breaks while removing source-host secrets and paths. */
export function redactRemoteModelDiagnostic(value: string, limit: number): string {
  const cleaned = stripVTControlCharacters(value.slice(0, 65536))
    .replace(/(^|\n)(\s*(?:cookie|set-cookie)\s*:\s*)[^\r\n]*/gi, "$1$2[redacted]")
    .replace(/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/-]+=*/gi, "[redacted]")
    .replace(
      /((?:["']?)(?:api[_-]?key|access[_-]?token|refresh[_-]?token|token|password|secret|authorization|cookie|set-cookie|client[_-]?secret)(?:["']?)\s*[:=]\s*)("[^"\n]*"|'[^'\n]*'|[^\s,;}]+)/gi,
      "$1[redacted]",
    )
    .replace(
      /\b(?:sk-[A-Za-z0-9_-]+|gh[pousr]_[A-Za-z0-9]+|github_pat_[A-Za-z0-9_]+|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)\b/g,
      "[redacted]",
    )
    .replace(/https?:\/\/[^\s<>"']+/gi, (address) => {
      try {
        const url = new URL(address);
        url.username = "";
        url.password = "";
        url.search = "";
        url.hash = "";
        return url.toString();
      } catch {
        return "[redacted URL]";
      }
    })
    .replace(/(?:\b[A-Za-z]:[\\/]|\\\\)[^\r\n"'<>]*/g, "[source path]")
    .replace(/(^|[\s("'=])(?:~?\/)[^\s/"')]+\/[^\s"')]+/g, "$1[source path]");
  // The shared redactor runs last: it adds the shapes the rules above lack (DB URL passwords, PEM blocks).
  return redactSecrets(cleaned).slice(0, limit).trim();
}

/** Only error messages and this request's diagnostic are shared, never the daemon log. */
export function sourceProviderFailureDetails(
  error: unknown,
  diagnostic?: string,
): RemoteModelFailureDetails | undefined {
  let raw = "";
  if (error instanceof Error) raw = error.message;
  else if (typeof error === "string") raw = error;
  const message = redactRemoteModelDiagnostic(raw, 4096);
  if (!message) return undefined;
  const detail = diagnostic ? redactRemoteModelDiagnostic(diagnostic, 8192) : "";
  return { message, ...(detail ? { diagnostic: detail } : {}) };
}
