import { redactSecrets } from "../../../safety/secret-redaction/index.js";
import { SONG_RUN_AUDIT_MAX_FIELD } from "./contracts.js";

const SECRET_PATTERNS: readonly RegExp[] = [
  /\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi,
  /\b(?:sk|pk|rk|ghp|gho|ghs|xox[abp]|AKIA)[-_A-Za-z0-9]{12,}/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]*/g,
  /(["']?\b(?:password|passwd|secret|token|api[_-]?key|authorization)\b["']?)(\s*[:=]\s*)(?:"[^"]*"|'[^']*'|\S+)/gi,
];

function stripControls(value: string): string {
  let out = "";
  for (const char of value) {
    const code = char.charCodeAt(0);
    out += (code < 32 && code !== 9 && code !== 10) || code === 127 ? " " : char;
  }
  return out;
}

/** Mask credential-shaped text (Bearer, `sk-`/`ghp_` keys, JWTs, `key=value`). No length bound. */
export function maskCredentials(value: string): string {
  let text = value;
  for (const pattern of SECRET_PATTERNS) {
    text = text.replace(pattern, (_match: string, name?: string, sep?: string) =>
      typeof name === "string" && typeof sep === "string"
        ? `${name}${sep}[redacted]`
        : "[redacted]",
    );
  }
  // Shapes the patterns above miss: DB URL passwords, PEM blocks, Discord tokens, netrc lines.
  return redactSecrets(text);
}

/** Strip control characters, mask credential-shaped text, and bound length. */
export function redactAuditText(value: string): string {
  const text = maskCredentials(stripControls(value));
  return text.length > SONG_RUN_AUDIT_MAX_FIELD
    ? `${text.slice(0, SONG_RUN_AUDIT_MAX_FIELD)}...`
    : text;
}
