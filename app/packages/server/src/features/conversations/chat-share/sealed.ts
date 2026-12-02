import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import {
  CHAT_SHARE_ALPHABET,
  HOSTED_CODE_LENGTH,
  canonicalChatShareBody,
  formatChatShareCode,
} from "./store.js";

/**
 * A hosted code is 24 characters: an 8-character lookup id the service stores, then a
 * 16-character secret (80 bits) it never receives. Two values are derived from the secret
 * with HKDF: an AES-256-GCM key, and a verifier the service stores only as a hash so it
 * returns ciphertext solely to someone who holds the whole code.
 */
const ID_LENGTH = 8;
const KEY_INFO = "lyre.chat-exchange.v1.key";
const VERIFIER_INFO = "lyre.chat-exchange.v1.verifier";
const IV_BYTES = 12;
const TAG_BYTES = 16;

export interface HostedCodeParts {
  id: string;
  secret: string;
}

export function newHostedCode(random: (size: number) => Uint8Array = randomBytes): {
  code: string;
  parts: HostedCodeParts;
} {
  let body = "";
  for (const byte of random(HOSTED_CODE_LENGTH)) body += CHAT_SHARE_ALPHABET[byte & 31];
  return {
    code: formatChatShareCode(body),
    parts: { id: body.slice(0, ID_LENGTH), secret: body.slice(ID_LENGTH) },
  };
}

export function parseHostedCode(input: string): HostedCodeParts | null {
  const body = canonicalChatShareBody(input);
  if (body?.length !== HOSTED_CODE_LENGTH) return null;
  return { id: body.slice(0, ID_LENGTH), secret: body.slice(ID_LENGTH) };
}

const base64url = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url");
const derive = (parts: HostedCodeParts, info: string) =>
  Buffer.from(
    hkdfSync("sha256", Buffer.from(parts.secret, "utf8"), Buffer.from(parts.id, "utf8"), info, 32),
  );

/** Sent to the service as a Bearer value (43 base64url characters). */
export function hostedVerifier(parts: HostedCodeParts): string {
  return base64url(derive(parts, VERIFIER_INFO));
}

/** The lookup id is bound as associated data so a blob cannot be replayed under another id. */
export function sealHosted(
  parts: HostedCodeParts,
  plaintext: string,
  random: (size: number) => Uint8Array = randomBytes,
): string {
  const iv = Buffer.from(random(IV_BYTES));
  const cipher = createCipheriv("aes-256-gcm", derive(parts, KEY_INFO), iv);
  cipher.setAAD(Buffer.from(parts.id, "utf8"));
  const body = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  return base64url(Buffer.concat([iv, cipher.getAuthTag(), body]));
}

/** Null for anything that does not authenticate, so tampering and wrong codes look alike. */
export function openHosted(parts: HostedCodeParts, sealed: string): string | null {
  try {
    const bytes = Buffer.from(sealed, "base64url");
    if (bytes.length < IV_BYTES + TAG_BYTES + 1) return null;
    const decipher = createDecipheriv(
      "aes-256-gcm",
      derive(parts, KEY_INFO),
      bytes.subarray(0, IV_BYTES),
    );
    decipher.setAAD(Buffer.from(parts.id, "utf8"));
    decipher.setAuthTag(bytes.subarray(IV_BYTES, IV_BYTES + TAG_BYTES));
    return Buffer.concat([
      decipher.update(bytes.subarray(IV_BYTES + TAG_BYTES)),
      decipher.final(),
    ]).toString("utf8");
  } catch {
    return null;
  }
}
