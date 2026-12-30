import type { BrowserAutomationResult } from "@getpaseo/protocol/browser-automation/rpc-schemas";
import { maskCredentials } from "../run-audit/redact.js";

/**
 * A browser's console and network log carries whatever the page wrote. Before a Bot or a person reads
 * it, cookies, keys and auth values are masked. Headers and bodies are never captured at all. This
 * masks known shapes and names; it is not a guarantee that no secret remains.
 */
const MESSAGE_MAX = 1000;
const MARK = "[redacted]";
const SECRET_NAME =
  /(?:token|secret|passw|passwd|pwd|auth|cookie|session|sid|signature|^sig$|key|jwt|credential|^code$|^state$|^ticket$)/i;
/** `Cookie:`, `Set-Cookie:`, `Authorization:` and similar, to the end of the line. */
const HEADER_LINE =
  /\b((?:set-)?cookie|(?:proxy-)?authorization|x-api-key|x-auth-token|x-csrf-token)(["']?\s*[:=]\s*)[^\r\n]+/gi;
/** `name=value` and `name: value` where the name says it is secret. */
const NAMED_VALUE =
  /\b([\w.-]*(?:token|secret|password|passwd|session|sessid|cookie|api[_-]?key|access[_-]?key|jwt|credential)[\w.-]*)(["']?\s*[:=]\s*["']?)[^\s"'&;,}]{3,}/gi;
const OPAQUE_VALUE = /^[A-Za-z0-9._~+/=-]{32,}$/;
const URL_IN_TEXT = /\b(?:https?|wss?):\/\/[^\s"'<>)\]]+/gi;

export function redactLogUrl(value: string): string {
  if (value.startsWith("data:")) return `${value.slice(0, value.indexOf(",") + 1)}…`;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return maskCredentials(value);
  }
  if (url.username || url.password) {
    url.username = "";
    url.password = "";
  }
  for (const name of new Set(url.searchParams.keys())) {
    const opaque = url.searchParams.getAll(name).some((entry) => OPAQUE_VALUE.test(entry));
    if (SECRET_NAME.test(name) || opaque) url.searchParams.set(name, MARK);
  }
  // Implicit sign-in flows put tokens in the fragment.
  if (url.hash.includes("=")) url.hash = MARK;
  return maskCredentials(url.toString().replaceAll("%5Bredacted%5D", MARK));
}

export function redactLogText(value: string): string {
  const text = value
    .replace(URL_IN_TEXT, redactLogUrl)
    .replace(HEADER_LINE, `$1$2${MARK}`)
    .replace(NAMED_VALUE, `$1$2${MARK}`);
  const masked = maskCredentials(text);
  return masked.length > MESSAGE_MAX ? `${masked.slice(0, MESSAGE_MAX)}…` : masked;
}

type LogsResult = Extract<BrowserAutomationResult, { command: "logs" }>;

export function redactBrowserLog(result: LogsResult): LogsResult {
  return {
    ...result,
    console: result.console.map((entry) =>
      Object.assign({}, entry, {
        // Redact before cutting, so a cut cannot leave the start of a secret unrecognised.
        message: redactLogText(entry.message),
        ...(entry.source ? { source: redactLogUrl(entry.source) } : {}),
      }),
    ),
    network: result.network.map((entry) =>
      Object.assign({}, entry, { url: redactLogUrl(entry.url) }),
    ),
  };
}
