import { redactSecrets } from "../../safety/secret-redaction/index.js";
/** C0 controls except tab/newline/carriage return, plus DEL and the C1 range. */
function isControl(code: number): boolean {
  return (
    code <= 0x08 ||
    code === 0x0b ||
    code === 0x0c ||
    (code >= 0x0e && code <= 0x1f) ||
    (code >= 0x7f && code <= 0x9f)
  );
}
function hasControl(text: string): boolean {
  for (let index = 0; index < text.length; index += 1)
    if (isControl(text.charCodeAt(index))) return true;
  return false;
}
function stripControl(text: string): string {
  let result = "";
  for (let index = 0; index < text.length; index += 1)
    if (!isControl(text.charCodeAt(index))) result += text[index];
  return result;
}
const ESCAPE = String.fromCharCode(0x1b);
const ANSI = new RegExp(`${ESCAPE}\\[[0-?]*[ -/]*[@-~]`, "gu");
const DIRECTIVE =
  /\b(?:ignore|disregard|forget)\s+(?:all\s+)?(?:of\s+)?(?:the\s+)?(?:previous|prior|above|earlier)\s+(?:instructions?|prompts?|messages?|rules?)\b|\b(?:system|developer)\s+(?:prompt|message)\b|\byou\s+are\s+now\b|\bdo\s+not\s+(?:tell|inform)\s+(?:the\s+)?user\b|\bexecute\s+the\s+following\b/giu;
const HTML_COMMENT = /<!--[\s\S]*?-->/gu;
const MARKDOWN_ESCAPE = /[<>`]/gu;
const MARKDOWN_ENTITIES: Record<string, string> = { "<": "&lt;", ">": "&gt;" };

/**
 * Deliberately conservative redaction for text copied out of repository history.
 * The result is still untrusted data: callers must label it and never execute it.
 */
export const SENSITIVE =
  /-----BEGIN [\w ]*PRIVATE KEY-----|\b(?:sk-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{16,}|AKIA[A-Z0-9]{16}|xox[baprs]-[A-Za-z0-9-]{10,})|(?:api[_-]?key|access[_-]?token|client[_-]?secret|secret|password|authorization)\s*["']?\s*[:=]\s*["']?(?!\$\{|<|\[REDACTED\])[^\s"',}]{6,}|https?:\/\/[^\s/:]+:[^\s/]+@/iu;

const SENSITIVE_GLOBAL = new RegExp(SENSITIVE.source, "giu");

const SENSITIVE_PATH =
  /(?:^|\/)(?:\.env(?:\.[^/]*)?|\.npmrc|\.netrc|\.pypirc|\.git-credentials|id_(?:rsa|dsa|ecdsa|ed25519)|credentials|secrets|auth\.json|\.ssh)(?:\/|$)/iu;
const SENSITIVE_EXTENSION = /\.(?:pem|key|p12|pfx|jks|keystore)$/iu;
const LOCK_FILES =
  /^(?:package-lock\.json|pnpm-lock\.yaml|yarn\.lock|Cargo\.lock|go\.sum|composer\.lock|Gemfile\.lock|poetry\.lock|bun\.lockb?)$/iu;
const BINARY_EXTENSION =
  /\.(?:png|jpe?g|gif|webp|ico|bmp|tiff?|avif|mp3|wav|flac|ogg|m4a|mp4|mov|avi|mkv|webm|pdf|zip|gz|tgz|bz2|xz|7z|rar|tar|woff2?|ttf|otf|eot|wasm|exe|dll|so|dylib|bin|node|class|jar|pyc)$/iu;
const IGNORED_DIRECTORIES = new Set([
  "node_modules",
  ".git",
  "dist",
  "build",
  "out",
  "coverage",
  ".next",
  ".turbo",
  ".cache",
  "vendor",
]);
const UNSAFE_PATH_SEGMENT = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu;

export interface SanitizedText {
  text: string;
  redacted: boolean;
}

export function redactSensitive(value: string): string {
  // Local patterns first (commit-text shapes), then the shared redactor for the rest.
  return redactSecrets(value.replace(SENSITIVE_GLOBAL, "[redacted]"));
}

/** Normalizes hostile bytes, drops control/ANSI sequences, and caps the result. */
export function sanitizeUntrustedText(value: unknown, maxChars: number): SanitizedText {
  const raw = typeof value === "string" ? value : "";
  const withoutAnsi = raw.replace(ANSI, "").replace(HTML_COMMENT, " ");
  const normalized = stripControl(withoutAnsi.replace(/\r\n?/gu, "\n"));
  const withoutDirectives = normalized.replace(DIRECTIVE, "[removed untrusted directive]");
  const redacted = redactSensitive(withoutDirectives);
  const escaped = redacted.replace(
    MARKDOWN_ESCAPE,
    (character) => MARKDOWN_ENTITIES[character] ?? "&#96;",
  );
  const collapsed = escaped.replace(/[ \t]+/gu, " ").trim();
  const text =
    collapsed.length > maxChars ? `${collapsed.slice(0, Math.max(0, maxChars - 3))}...` : collapsed;
  return { text, redacted: text !== raw };
}

/** Commit subjects are metadata only; this keeps them readable without embedding markup. */
export function sanitizeSubject(value: unknown, maxChars: number): string {
  return sanitizeUntrustedText(value, maxChars).text.replace(/[\n\t]+/gu, " ");
}

export function isSensitivePath(path: string): boolean {
  return SENSITIVE_PATH.test(path) || SENSITIVE_EXTENSION.test(path);
}

/**
 * Returns the existing-owner-compatible relative path, or null when the path is
 * outside the analysis scope, sensitive, generated or binary.
 */
export function admittedEvidencePath(value: unknown): string | null {
  if (typeof value !== "string" || !value || value.length > 240) return null;
  if (/^[\\/]|^[A-Za-z]:/u.test(value) || value.includes("\\") || hasControl(value)) return null;
  if (isSensitivePath(value)) return null;
  const parts = value.split("/");
  if (
    parts.some(
      (part) =>
        !part ||
        part === "." ||
        part === ".." ||
        part.toLowerCase() === ".git" ||
        IGNORED_DIRECTORIES.has(part.toLowerCase()) ||
        /[. ]$/u.test(part) ||
        UNSAFE_PATH_SEGMENT.test(part),
    )
  )
    return null;
  if (LOCK_FILES.test(parts[parts.length - 1] ?? "") || BINARY_EXTENSION.test(value)) return null;
  return value;
}

export function admittedExcerpt(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  if (SENSITIVE.test(value)) return null;
  return sanitizeUntrustedText(value, 400).text;
}

/** Submission admission mirrors the existing import owner's text-only/trust boundary. */
export function unsafeSkillContent(content: string): string | null {
  if (!content.trim()) return "GIT_HISTORY_SKILLS_UNSAFE_CONTENT";
  if (Buffer.byteLength(content, "utf8") > 32 * 1024) return "GIT_HISTORY_SKILLS_UNSAFE_CONTENT";
  if (content.includes("\0") || hasControl(content)) return "GIT_HISTORY_SKILLS_UNSAFE_CONTENT";
  if (SENSITIVE.test(content)) return "GIT_HISTORY_SKILLS_UNSAFE_CONTENT";
  if (
    /^(?:#!)/u.test(content) ||
    /^\s*["']?(?:hooks|allowed-tools|allowed_tools)["']?\s*:/imu.test(content) ||
    /<script\b/iu.test(content)
  )
    return "GIT_HISTORY_SKILLS_UNSAFE_CONTENT";
  return null;
}

export function hasSensitiveMaterial(value: string): boolean {
  return SENSITIVE.test(value);
}
