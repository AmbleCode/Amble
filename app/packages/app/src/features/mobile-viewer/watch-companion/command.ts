/**
 * The full approval command shown on the watch. It is redacted on the phone first, cut at a
 * hard cap, and marked when cut; the watch disables Allow for a cut command.
 */
export const WATCH_COMMAND_MAX_CHARS = 6000;

export interface PreparedWatchCommand {
  command: string;
  truncated: boolean;
  redacted: boolean;
}

const PEM_BLOCK = /-----BEGIN [A-Z0-9 ]+-----[\s\S]*?-----END [A-Z0-9 ]+-----/gu;
const TOKEN_PATTERNS: readonly RegExp[] = [
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/gu,
  /\bgithub_pat_[A-Za-z0-9_]{20,}\b/gu,
  /\bsk-[A-Za-z0-9_-]{16,}\b/gu,
  /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/gu,
  /\bAKIA[0-9A-Z]{16}\b/gu,
  /\bAIza[0-9A-Za-z_-]{30,}\b/gu,
];
const AUTHORIZATION = /\b(authorization\s*:\s*)(bearer\s+)?[^\s"']+/giu;
const BEARER = /\bbearer\s+[A-Za-z0-9._~+/-]+=*/giu;
const KEY_VALUE =
  /((?:[A-Za-z0-9_.-]*(?:password|passwd|token|secret|api[_-]?key|access[_-]?key|private[_-]?key|client[_-]?secret|daemonPublicKeyB64|relayKey)[A-Za-z0-9_.-]*)\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;]+)/giu;
const URL_USERINFO = /(\b[a-z][a-z0-9+.-]*:\/\/)[^/\s@]+@/giu;
const QUERY_SECRET =
  /([?&](?:password|passwd|token|secret|key|api[_-]?key|code|signature|sig)=)[^&\s"']+/giu;

function stripControlCharacters(value: string): string {
  let output = "";
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if (code <= 0x08 || code === 0x0b || code === 0x0c || (code >= 0x0e && code <= 0x1f)) continue;
    if (code === 0x7f) continue;
    output += character;
  }
  return output;
}

/** Removes control characters except tab and newline, and normalizes CRLF. */
function normalize(text: string): string {
  return stripControlCharacters(text.replace(/\r\n?/gu, "\n"));
}

/** Returns the text and whether anything was replaced by a marker. */
export function redactWatchCommand(text: string): { text: string; redacted: boolean } {
  let redacted = false;
  let value = normalize(text);
  const replace = (pattern: RegExp, replacement: string) => {
    const next = value.replace(pattern, replacement);
    if (next !== value) redacted = true;
    value = next;
  };
  replace(PEM_BLOCK, "[redacted-private-key]");
  for (const pattern of TOKEN_PATTERNS) replace(pattern, "[redacted-token]");
  replace(AUTHORIZATION, "$1[redacted]");
  replace(BEARER, "[redacted]");
  replace(KEY_VALUE, "$1[redacted]");
  replace(URL_USERINFO, "$1[redacted]@");
  replace(QUERY_SECRET, "$1[redacted]");
  return { text: value, redacted };
}

export function prepareWatchCommand(
  input: string | undefined,
  maxChars = WATCH_COMMAND_MAX_CHARS,
): PreparedWatchCommand | undefined {
  if (typeof input !== "string" || !input.trim()) return undefined;
  const { text, redacted } = redactWatchCommand(input);
  const characters = Array.from(text);
  if (characters.length <= maxChars) return { command: text, truncated: false, redacted };
  return { command: characters.slice(0, maxChars).join(""), truncated: true, redacted };
}

const COMMAND_KEYS = ["command", "cmd", "script", "code", "shell"] as const;

/**
 * The best available full command from a pending tool request. The chat card uses the same
 * `input`; a request with no command-shaped field falls back to its description or name.
 */
export function watchCommandText(request: {
  name: string;
  title?: string;
  description?: string;
  input?: Record<string, unknown>;
}): string | undefined {
  const input = request.input;
  if (input) {
    for (const key of COMMAND_KEYS) {
      const value = input[key];
      if (typeof value === "string" && value.trim()) return value;
    }
    if (Array.isArray(input.command) && input.command.every((part) => typeof part === "string"))
      return input.command.join(" ");
  }
  return request.description?.trim() || request.title?.trim() || undefined;
}
