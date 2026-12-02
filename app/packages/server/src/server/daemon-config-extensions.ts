import { z } from "zod";

/**
 * Forward compatibility for the persisted `daemon` block.
 *
 * A newer host may add settings this host does not know. Dropping or rejecting them would
 * make a downgrade lose the user's saved preferences, so unknown settings pass through
 * untouched. That is only safe for settings that cannot narrow what is allowed: an older
 * host that ignored an authority-restricting setting would silently permit what the newer
 * host forbids. Unknown keys that name an authority concept therefore fail closed, and the
 * host refuses to load the config rather than run with a restriction it cannot enforce.
 *
 * Limits of the rule:
 * - Matching is best effort, by key name only. A restricting setting whose name contains no
 *   authority word is still passed through and ignored.
 * - Only the top-level key is judged. Nested content of a benign-named key is not inspected.
 * - Over-matching is deliberate. A newer benign key that contains an authority word (for
 *   example `originalFontSize`) makes an older host refuse the config on a downgrade, with a
 *   message naming the key, instead of ignoring it. Refusing is the safe direction; the cost
 *   is availability after a downgrade.
 * - The size cap counts UTF-8 bytes of the serialized value; the key cap counts keys.
 *
 * Conventions for new settings:
 * - A setting that grants, denies, scopes or restricts access must carry an authority word in
 *   its key (AUTHORITY_KEY_ROOTS / AUTHORITY_WORD_FORMS). The compatibility test classifies
 *   every known authority key against the rule.
 * - There is no opt-out marker: an additive setting whose key contains an authority word is
 *   refused by older hosts like any other, so name non-authority settings without those words.
 */

// Lowercase roots, matched anywhere in the key without regard to case. Over-matching a benign
// key only makes an older host refuse a config, which is the safe direction.
export const AUTHORITY_KEY_ROOTS = [
  "access",
  "acl",
  "address",
  "admin",
  "allow",
  "anonymous",
  "apikey",
  "approval",
  "audit",
  "auth",
  "banned",
  "bind",
  "block",
  "bypass",
  "capabilit",
  "certificate",
  "cidr",
  "cipher",
  "clipboard",
  "confirm",
  "consent",
  "container",
  "computeruse",
  "cookie",
  "cors",
  "credential",
  "csrf",
  "denied",
  "deny",
  "developer",
  "device",
  "disable",
  "domain",
  "e2ee",
  "egress",
  "encrypt",
  "endpoint",
  "entitle",
  "exclud",
  "expir",
  "filesystem",
  "filter",
  "firewall",
  "forbid",
  "grant",
  "guard",
  "guest",
  "harden",
  "host",
  "hsts",
  "ingress",
  "invitation",
  "isolat",
  "jail",
  "jwt",
  "killswitch",
  "license",
  "limit",
  "listen",
  "lock",
  "login",
  "max",
  "mfa",
  "network",
  "offline",
  "origin",
  "owner",
  "paranoid",
  "pairing",
  "panic",
  "passcode",
  "passphrase",
  "passwd",
  "password",
  "perm",
  "policy",
  "principal",
  "private",
  "privilege",
  "project",
  "proxy",
  "public",
  "quota",
  "rbac",
  "rebind",
  "reject",
  "relay",
  "remote",
  "require",
  "refus",
  "restrict",
  "revo",
  "role",
  "root",
  "rule",
  "safe",
  "sandbox",
  "scope",
  "secret",
  "session",
  "share",
  "sharing",
  "signature",
  "signin",
  "signingkey",
  "ssl",
  "strict",
  "subnet",
  "throttl",
  "tier",
  "timeout",
  "tls",
  "token",
  "trust",
  "verify",
  "viewer",
  "web",
  "concurrency",
  "emergency",
  "list",
  "privatekey",
  "readonly",
  "viewonly",
  "localonly",
  "loopbackonly",
  "onlylocal",
] as const;

// Short or ambiguous words ("plan", "language", "skills", "associate", "settle") are matched
// only as a whole camelCase, upper-case or leading word.
export const AUTHORITY_WORD_FORMS = [
  "cert",
  "csp",
  "iam",
  "kill",
  "lan",
  "otp",
  "pin",
  "rps",
  "signed",
  "sso",
  "ttl",
] as const;

function caseInsensitive(root: string): string {
  return [...root].map((char) => `[${char}${char.toUpperCase()}]`).join("");
}

function wordForm(word: string): string {
  const capitalized = word[0].toUpperCase() + word.slice(1);
  return `[a-z0-9_-]${capitalized}(?![a-z])|^[${word[0]}${word[0].toUpperCase()}]${word.slice(1)}(?![a-z])|${word.toUpperCase()}`;
}

// A `no` prefix before a capital negates a capability: noTerminal, noShell, noExec.
const NEGATED_FORM = "^no[A-Z]";

// ECMAScript syntax with no flags, so the same source validates in the published JSON schema.
export const AUTHORITY_KEY_PATTERN = [
  ...AUTHORITY_KEY_ROOTS.map(caseInsensitive),
  ...AUTHORITY_WORD_FORMS.map(wordForm),
  NEGATED_FORM,
].join("|");

const AUTHORITY_KEY_REGEX = new RegExp(AUTHORITY_KEY_PATTERN);

// Plain identifiers only. Anything else ("__proto__", dotted paths, empty) is not a setting a
// newer host would have written.
const EXTENSION_KEY_SHAPE = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;
const MAX_EXTENSION_KEYS = 64;
const MAX_EXTENSION_VALUE_BYTES = 64 * 1024;

export function isAuthorityKey(key: string): boolean {
  return AUTHORITY_KEY_REGEX.test(key);
}

function isRefusedExtensionKey(key: string): boolean {
  return !EXTENSION_KEY_SHAPE.test(key) || isAuthorityKey(key);
}

/**
 * Accepts unknown keys beside the known ones, rejecting any that could be authority
 * restrictions or are not shaped like a setting. Known keys keep their own validation.
 */
export function withFailClosedExtensions<T extends z.ZodRawShape>(schema: z.ZodObject<T>) {
  const known = new Set(Object.keys(schema.shape));
  return schema
    .catchall(z.unknown())
    .superRefine((value, context) => {
      const unknown = Object.keys(value).filter((key) => !known.has(key));
      if (unknown.length > MAX_EXTENSION_KEYS) {
        context.addIssue({
          code: "custom",
          message: `At most ${MAX_EXTENSION_KEYS} unrecognized settings are preserved`,
        });
        return;
      }
      for (const key of unknown) {
        if (isRefusedExtensionKey(key)) {
          context.addIssue({
            code: "custom",
            path: [key],
            message: `Unrecognized setting that may restrict access; update Amble to a version that supports ${JSON.stringify(key.slice(0, 80))}`,
          });
          continue;
        }
        const serialized = JSON.stringify((value as Record<string, unknown>)[key]);
        if (serialized !== undefined && Buffer.byteLength(serialized) > MAX_EXTENSION_VALUE_BYTES) {
          context.addIssue({
            code: "custom",
            path: [key],
            message: `Unrecognized setting ${JSON.stringify(key)} is too large to preserve`,
          });
        }
      }
    })
    .meta({
      propertyNames: {
        anyOf: [
          { enum: [...known] },
          {
            allOf: [
              { pattern: EXTENSION_KEY_SHAPE.source },
              { not: { pattern: AUTHORITY_KEY_PATTERN } },
            ],
          },
        ],
      },
    });
}
