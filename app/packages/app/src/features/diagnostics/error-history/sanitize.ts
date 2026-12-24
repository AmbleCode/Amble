import { maskPassphrases } from "@/features/safety/secret-redaction";

const APPLICATION_LINK_PATTERN =
  /\b(?:amble|amble-foundation|amble-foundation|amble|amble):\/\/\S+/gi;
const GENERIC_URL_PATTERN = /\b[a-z][a-z0-9+.-]*:\/\/\S+/gi;
const QUERY_SECRET_PATTERN =
  /([?&](?:password|token|secret|key|publicKey|daemonPublicKeyB64|code|invitation)=)[^&\s"']+/gi;
const KEY_VALUE_SECRET_PATTERN =
  /((?:password|token|secret|authorization|api[_-]?key|daemonPublicKeyB64|relayKey)\s*[:=]\s*)("[^"]+"|'[^']+'|[^\s,}]+)/gi;
const BEARER_PATTERN = /\bbearer\s+[A-Za-z0-9._~+/-]+=*/gi;

export function stripSecretsFromText(text: string): string {
  if (!text) return text;
  return maskPassphrases(text)
    .replace(APPLICATION_LINK_PATTERN, "[redacted-link]")
    .replace(BEARER_PATTERN, "[redacted]")
    .replace(QUERY_SECRET_PATTERN, "$1[redacted]")
    .replace(KEY_VALUE_SECRET_PATTERN, "$1[redacted]")
    .replace(GENERIC_URL_PATTERN, "[redacted-url]");
}

export function boundContextValue(value: string, maxChars = 200): string {
  const normalized = stripSecretsFromText(value.trim());
  if (normalized.length <= maxChars) return normalized;
  return `${normalized.slice(0, maxChars)}[truncated]`;
}
