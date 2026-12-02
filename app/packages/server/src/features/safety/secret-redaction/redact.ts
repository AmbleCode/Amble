/**
 * Credential redaction for text that may be logged, archived or shown (diagnostics, audit rows,
 * MCP failures). Portions of the patterns Copyright (c) 2025 Nous Research (MIT);
 * see README.md for the fix list. Matching is
 * shape-based and best-effort: a clean result does not prove text holds no secret.
 */

export const REDACTED = "[redacted]";

export interface RedactOptions {
  /**
   * Also mask credential-named URL query values (`?api_key=...`). Off by default because live flows
   * hand users magic links; turn it on for sinks nobody follows (archives, telemetry, logs).
   */
  urls?: boolean;
  /** Mask E.164 phone numbers. Opt-in: numbers are ordinary content unless a sink asks. */
  phoneNumbers?: boolean;
  /** Exact secret values to mask wherever they appear (configured headers, applied env). */
  knownSecrets?: readonly string[];
}

const PLACEHOLDER =
  /^(?:\[?redacted(?::[a-z0-9-]+)?\]?|\*{3,}|x{4,}|<[^>]*>|\$\{[^}]*\}|\$[A-Z_][A-Z0-9_]*|%[A-Z_][A-Z0-9_]*%|changeme|password|bearer|basic)$/i;

function isPlaceholder(value: string): boolean {
  return PLACEHOLDER.test(value.replace(/^["']|["']$/g, "").trim());
}

// --- Private keys -----------------------------------------------------------------------------
// Covers a bare PEM and one held inside JSON (a service-account `private_key` is `\n`-escaped text
// inside a string), because the match is on the armor and runs to the matching END marker.
const PEM_BLOCK =
  /-----BEGIN ([A-Z0-9 ]*PRIVATE KEY(?: BLOCK)?)-----[\s\S]*?(?:-----END \1-----|(?=["']\s*[,}\]])|$)/g;

// --- Token shapes -----------------------------------------------------------------------------
const TOKEN_SHAPES: readonly RegExp[] = [
  /\b(?:sk|pk|rk)-[A-Za-z0-9_-]{16,}/g,
  /\bsk_(?:live|test)_[A-Za-z0-9]{16,}/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{40,}/g,
  /\bglpat-[A-Za-z0-9_-]{16,}/g,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/g,
  /\bxapp-[A-Za-z0-9-]{10,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bAIza[A-Za-z0-9_-]{30,}/g,
  /\bnpm_[A-Za-z0-9]{30,}/g,
  /\bhf_[A-Za-z0-9]{30,}/g,
  /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g,
];

const AUTH_SCHEME = /\b(Bearer|Basic)\s+(?!\[redacted\])[A-Za-z0-9._~+/=-]{8,}/gi;

// --- URLs -------------------------------------------------------------------------------------
const DB_SCHEMES = "(?:postgres(?:ql)?|mysql|mariadb|mongodb(?:\\+srv)?|rediss?|amqps?)";
/** `postgres://user:PASSWORD@host`; the password may hold `:` but not `://`. */
const DB_URL_PASSWORD = new RegExp(
  `(\\b${DB_SCHEMES}://[^:\\s/@]*:)((?:[^@\\s:]|:(?!//))+)(@)`,
  "gi",
);
/** The same schemes (and `jdbc:` forms) also take the password as a query parameter. */
const DB_URL_WITH_QUERY = new RegExp(`\\b${DB_SCHEMES}://(?:[^\\s?#:]|:(?!//))*\\?[^\\s#]+`, "gi");
const DB_QUERY_PASSWORD = /([?&;](?:password|pwd)=)([^&;#\s"'<>]+)/gi;
const URL_USERINFO = /(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/:@]+:[^\s/@]+@/gi;
/** `https://TOKEN@github.com/...`: a lone userinfo run is a credential, not a user name. */
const URL_BARE_TOKEN = /(\bhttps?:\/\/)([A-Za-z0-9_-]{20,})(@)/gi;
const QUERY_SECRET =
  /([?&;][^=&;\s#]*(?:key|token|secret|password|passwd|pass[_-]?phrase|pwd|auth|sig|signature|session|jwt|credential|code)[^=&;\s#]*=)[^&;\s#"'<>]+/gi;

// --- Assignments ------------------------------------------------------------------------------
const KEY_VALUE =
  /(?<![?&;])(["']?\b[\w.-]*(?:password|passwd|pass[_-]?phrase(?!-(?:fd|file)(?![\w-]))|pwd|secret|token|api[_-]?key|authorization|private[_-]?key|credentials?)[\w.-]*["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s,;&}"']+)/gi;

// --- Passphrases on a command line ------------------------------------------------------------
// The `--passphrase` flag is masked. `--passphrase-fd` and `-file` take no secret.
// A value is a quoted run (escapes allowed), a quoted run inside JSON text (\"x\"), or one word.
const FLAG_VALUE = String.raw`\\"(?:(?!\\")[^"\r\n]){0,512}\\"|"(?:\\[\s\S]|[^"\\\r\n]){0,512}"|'[^'\r\n]{0,512}'|[^\s"';|&<>]+`;
const PASSPHRASE_FLAG = new RegExp(
  String.raw`((?<![\w-])--passphrase(?:\s*=\s*|[ \t]+))(${FLAG_VALUE})`,
  "g",
);
/** `openssl ... -passin pass:SECRET`, also with the whole argument quoted. */
const OPENSSL_PASS = new RegExp(
  String.raw`((?<![\w-])-pass(?:in|out)?[ \t]+)(\\"pass:(?:(?!\\")[^"\r\n]){1,512}\\"|"pass:[^"\r\n]{1,512}"|'pass:[^'\r\n]{1,512}'|pass:(?:${FLAG_VALUE}))`,
  "g",
);
/** `ssh-keygen` with its arguments, up to an unquoted separator. */
const SSH_KEYGEN = /\bssh-keygen\b(?:"[^"\r\n]*"|'[^'\r\n]*'|[^"';|&\r\n])*/g;
const SSH_KEYGEN_PASS = new RegExp(String.raw`((?<![\w-])-[NP][ \t]*)(${FLAG_VALUE})`, "g");

/** Drops the quotes around a value, also the `\"` of a value inside JSON text. */
const unquote = (value: string): string => value.replace(/^\\?["']|\\?["']$/g, "");

/** Empty values and variable references carry no secret. */
function maskArgument(all: string, head: string, value: string): string {
  const bare = unquote(value);
  return !bare || isPlaceholder(bare) || value.includes(REDACTED) ? all : `${head}${REDACTED}`;
}

function redactPassphraseArguments(text: string): string {
  let out = text.replace(PASSPHRASE_FLAG, maskArgument);
  out = out.replace(OPENSSL_PASS, (all, head: string, value: string) => {
    const bare = unquote(unquote(value).replace(/^pass:/, ""));
    return !bare || isPlaceholder(bare) ? all : `${head}pass:${REDACTED}`;
  });
  return out.replace(SSH_KEYGEN, (command) => command.replace(SSH_KEYGEN_PASS, maskArgument));
}

const PASSPHRASE_ASSIGNMENT =
  /pass[_-]?phrase(?!-(?:fd|file)(?![\w-]))[\w.-]{0,64}["']?\s*[:=]\s*(?!["']?[$<%[])["']?[^\s"']/i;

/**
 * True when text carries a passphrase as an argument or an assignment. For rules that refuse text
 * instead of masking it.
 */
export function containsPassphrase(text: string): boolean {
  return PASSPHRASE_ASSIGNMENT.test(text) || redactPassphraseArguments(text) !== text;
}

// --- Discord ----------------------------------------------------------------------------------
// Left boundary: no token character before it, or an escape spelling whose last character is a
// letter/digit glued to the token (`\n`, `\b`, `\f`, `\x0c`, `%0A`, ` `).
const DISCORD_LEFT =
  "(?:(?<![A-Za-z0-9_.-])|(?<=\\\\[nrtbf]|\\\\x[0-9A-Fa-f]{2}|%[0-9A-Fa-f]{2}|\\\\u[0-9A-Fa-f]{4}))";
const DISCORD_TAIL = "(?![A-Za-z0-9_-]|\\.[A-Za-z0-9_-])";
/** Legacy `mfa.` tokens carry exactly 84 characters; a shorter run is a dotted name. */
const DISCORD_MFA = new RegExp(`${DISCORD_LEFT}mfa\\.[A-Za-z0-9_-]{84}${DISCORD_TAIL}`, "g");
const DISCORD_ID_FORM = new RegExp(
  `${DISCORD_LEFT}([MNO][A-Za-z0-9_-]{22,27})\\.[A-Za-z0-9_-]{6,7}\\.[A-Za-z0-9_-]{27,}${DISCORD_TAIL}`,
  "g",
);

/** The first segment of a real bot token is the base64 of a numeric user id. */
function isSnowflakeSegment(segment: string): boolean {
  const decoded = Buffer.from(segment.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString(
    "latin1",
  );
  return /^\d{17,20}$/.test(decoded);
}

// --- netrc ------------------------------------------------------------------------------------
const NETRC_LINE = /^([ \t]*)((?:machine|default|login|account|port|password)\b[^\r\n]*)/gm;
const NETRC_TOKEN = /"[^"\r\n]*"?|\S+/g;

/** netrc is whitespace-separated keyword/value tokens, so several entries may share a line. */
function redactNetrcLine(line: string): string {
  if (!/\b(?:machine|default|login)\b/.test(line)) return line;
  let out = "";
  let pos = 0;
  let afterPassword = false;
  for (const match of line.matchAll(NETRC_TOKEN)) {
    const value = match[0];
    const start = match.index ?? 0;
    if (afterPassword && !/^[=:]/.test(value) && !isPlaceholder(value)) {
      out += line.slice(pos, start) + REDACTED;
      pos = start + value.length;
    }
    afterPassword = !afterPassword && value === "password";
  }
  return out + line.slice(pos);
}

// --- Phone numbers (opt-in) -------------------------------------------------------------------
const E164 = /(?<![\w+])\+[1-9]\d{9,14}(?!\d)/g;

/** Mask credentials in `text`. Never throws on any string input. */
export function redactSecrets(text: string, options: RedactOptions = {}): string {
  if (!text) return text;
  let out = text;
  for (const secret of options.knownSecrets ?? []) {
    if (secret.length >= 4) out = out.split(secret).join(REDACTED);
  }
  out = out.replace(PEM_BLOCK, "[redacted private key]");
  out = redactPassphraseArguments(out);
  if (out.includes("://")) {
    out = out.replace(DB_URL_PASSWORD, (all, head: string, password: string, at: string) =>
      isPlaceholder(password) ? all : `${head}${REDACTED}${at}`,
    );
    out = out.replace(DB_URL_WITH_QUERY, (url) =>
      url.replace(DB_QUERY_PASSWORD, (all, name: string, value: string) =>
        isPlaceholder(value) ? all : `${name}${REDACTED}`,
      ),
    );
    out = out.replace(URL_USERINFO, (all, scheme: string) =>
      /^\[redacted/i.test(all.slice(scheme.length)) ||
      isPlaceholder(all.slice(scheme.length).replace(/^[^:]*:|@$/g, ""))
        ? all
        : `${scheme}${REDACTED}@`,
    );
    out = out.replace(URL_BARE_TOKEN, `$1${REDACTED}$3`);
  }
  if (options.urls && out.includes("?")) out = out.replace(QUERY_SECRET, `$1${REDACTED}`);
  out = out.replace(AUTH_SCHEME, `$1 ${REDACTED}`);
  for (const shape of TOKEN_SHAPES) out = out.replace(shape, REDACTED);
  out = out.replace(DISCORD_MFA, REDACTED);
  out = out.replace(DISCORD_ID_FORM, (all, first: string) =>
    isSnowflakeSegment(first) ? REDACTED : all,
  );
  if (/\bpassword\b/.test(out)) {
    out = out.replace(
      NETRC_LINE,
      (_all, indent: string, line: string) => indent + redactNetrcLine(line),
    );
  }
  out = out.replace(KEY_VALUE, (all, head: string, value: string) =>
    isPlaceholder(value) || value.includes(REDACTED) ? all : `${head}${REDACTED}`,
  );
  if (options.phoneNumbers && out.includes("+")) out = out.replace(E164, "[phone]");
  return out;
}
