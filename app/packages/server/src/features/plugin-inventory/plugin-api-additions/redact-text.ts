/**
 * Secret scrubbing for text a plugin stores or uploads. The patterns here are written for Amble.
 *
 * Replacements are sentinels such as `[REDACTED:api-key]`, never a partial mask: a prefix or
 * suffix of a credential is itself a hint, and a stable placeholder cannot be mistaken for a
 * usable secret. Redaction is best effort. A clean result does not prove the text holds no secret.
 */

const PREFIXED_TOKENS: readonly [string, RegExp][] = [
  ["api-key", /\bsk-(?:ant-|proj-|or-v1-)?[A-Za-z0-9_-]{16,}/g],
  ["github-token", /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})/g],
  ["gitlab-token", /\bglpat-[A-Za-z0-9_-]{16,}/g],
  ["slack-token", /\bxox[abposr]-[A-Za-z0-9-]{10,}/g],
  ["aws-key-id", /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g],
  ["google-key", /\bAIza[A-Za-z0-9_-]{30,}/g],
  ["huggingface-token", /\bhf_[A-Za-z0-9]{30,}/g],
  ["npm-token", /\bnpm_[A-Za-z0-9]{30,}/g],
  ["stripe-key", /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{16,}/g],
  ["jwt", /\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g],
];

const PRIVATE_KEY_BLOCK =
  /-----BEGIN (?:[A-Z ]+ )?PRIVATE KEY-----[\s\S]*?(?:-----END (?:[A-Z ]+ )?PRIVATE KEY-----|$)/g;

const BEARER = /\b(Bearer\s+)[A-Za-z0-9._~+/=-]{16,}/gi;

/** `password=hunter2`, `"api_key": "abc"`, `export GH_TOKEN=abc`. Keeps the key, drops the value. */
const CREDENTIAL_ASSIGNMENT =
  /\b([A-Za-z0-9_]*?(?:password|passwd|passphrase|secret|token|api[_-]?key|access[_-]?key|private[_-]?key|credential)[A-Za-z0-9_]*["']?\s*[:=]\s*)("[^"\r\n]*"|'[^'\r\n]*'|[^\s"',;&}\])]+)/gi;

const URL_USERINFO = /\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@:]+:[^\s/@]+@/gi;

import { redactSecrets } from "../../safety/secret-redaction/index.js";

export interface RedactTextOptions {
  /** Extra patterns the plugin knows about. Each match is replaced by `[REDACTED:custom]`. */
  extraPatterns?: readonly RegExp[];
}

export function redactText(text: string, options: RedactTextOptions = {}): string {
  if (typeof text !== "string") return "";
  if (text.length === 0) return text;
  let out = text.replace(PRIVATE_KEY_BLOCK, "[REDACTED:private-key]");
  for (const [kind, pattern] of PREFIXED_TOKENS) out = out.replace(pattern, `[REDACTED:${kind}]`);
  out = out.replace(BEARER, "$1[REDACTED:bearer-token]");
  out = out.replace(URL_USERINFO, "$1[REDACTED:url-credentials]@");
  out = out.replace(CREDENTIAL_ASSIGNMENT, (match: string, prefix: string, value: string) => {
    // Leave an already-redacted value and a bare reference such as `token=$TOKEN` alone.
    if (value.startsWith("[REDACTED") || /^\$\{?[A-Za-z_]/.test(value)) return match;
    return `${prefix}[REDACTED:credential]`;
  });
  for (const extra of options.extraPatterns ?? []) {
    const flags = extra.flags.includes("g") ? extra.flags : `${extra.flags}g`;
    out = out.replace(new RegExp(extra.source, flags), "[REDACTED:custom]");
  }
  // The shared redactor adds the shapes this list lacks (database URL passwords, netrc, Discord
  // tokens, PEM keys inside JSON). It leaves the sentinels above alone.
  return redactSecrets(out);
}
