// Blind rooms mailbox authentication and replay protection (Amble 0.2.7).
// Adapted from Hermes Conduit notifier/mailbox/src/auth.mjs (MIT, Copyright (c) 2026 Hermes Conduit).
import { createHash, createPublicKey, verify } from "node:crypto";

export const SIGNATURE_WINDOW_SECONDS = 300;
const KEY_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const AUTHORIZATION_PATTERN =
  /^Mailbox-Ed25519 ts=(\d{1,12}),nonce=([A-Za-z0-9_-]{16,64}),sig=([A-Za-z0-9_-]{86})$/;

export function sha256Base64Url(bytes: Uint8Array | string): string {
  return createHash("sha256").update(bytes).digest("base64url");
}

export function inboxIdFor(key: Uint8Array): string {
  return sha256Base64Url(key);
}

export function parsePublicKey(value: unknown): Buffer | undefined {
  if (typeof value !== "string" || !KEY_PATTERN.test(value)) return undefined;
  const key = Buffer.from(value, "base64url");
  return key.length === 32 && key.toString("base64url") === value ? key : undefined;
}

export function tokenHash(token: string): string {
  return sha256Base64Url(Buffer.from(token, "utf8"));
}

export function signedString(input: {
  method: string;
  host: string;
  target: string;
  ts: string | number;
  nonce: string;
  body: Uint8Array;
}): Buffer {
  return Buffer.from(
    `mailbox-v1\n${input.method}\n${input.host}\n${input.target}\n${input.ts}\n${input.nonce}\n${sha256Base64Url(input.body)}`,
    "utf8",
  );
}

export interface VerifiedSignature {
  signature: string;
  until: number;
}

export function verifyOwnerSignature(input: {
  key: Uint8Array;
  method: string;
  host: string;
  target: string;
  body: Uint8Array;
  authorization: string | undefined;
  now: number;
}): VerifiedSignature | undefined {
  const match = AUTHORIZATION_PATTERN.exec(
    typeof input.authorization === "string" ? input.authorization : "",
  );
  if (!match) return undefined;
  const ts = Number(match[1]);
  if (Math.abs(input.now - ts) > SIGNATURE_WINDOW_SECONDS) return undefined;
  const sigBytes = Buffer.from(match[3]!, "base64url");
  const canonicalSig = sigBytes.toString("base64url");
  if (sigBytes.length !== 64 || canonicalSig !== match[3]) return undefined;
  try {
    const publicKey = createPublicKey({
      key: { kty: "OKP", crv: "Ed25519", x: Buffer.from(input.key).toString("base64url") },
      format: "jwk",
    });
    const message = signedString({
      method: input.method,
      host: input.host,
      target: input.target,
      ts: match[1]!,
      nonce: match[2]!,
      body: input.body,
    });
    if (!verify(null, message, publicKey, sigBytes)) return undefined;
  } catch {
    return undefined;
  }
  return { signature: canonicalSig, until: ts + SIGNATURE_WINDOW_SECONDS + 1 };
}

interface ReplayRoom {
  claims: Map<string, number>;
  sweptAt: number;
}

function forgetExpired(claims: Map<string, number>, now: number): number {
  let forgotten = 0;
  for (const [signature, until] of claims) {
    if (until > now) continue;
    claims.delete(signature);
    forgotten += 1;
  }
  return forgotten;
}

export class ReplayCache {
  private readonly inboxes = new Map<string, ReplayRoom>();

  constructor(readonly maxPerInbox = 7_200) {}

  seen(inbox: string, signature: string, now: number): boolean {
    const until = this.inboxes.get(inbox)?.claims.get(signature);
    return until !== undefined && until > now;
  }

  claim(inbox: string, signature: string, now: number, until: number): boolean {
    if (this.seen(inbox, signature, now)) return false;
    let room = this.inboxes.get(inbox);
    if (!room) {
      room = { claims: new Map(), sweptAt: 0 };
      this.inboxes.set(inbox, room);
    }
    if (room.claims.size >= this.maxPerInbox && room.sweptAt !== now) {
      room.sweptAt = now;
      forgetExpired(room.claims, now);
    }
    if (room.claims.size >= this.maxPerInbox) return false;
    room.claims.set(signature, until);
    return true;
  }

  sweep(now: number): number {
    let forgotten = 0;
    for (const [inbox, room] of this.inboxes) {
      forgotten += forgetExpired(room.claims, now);
      if (!room.claims.size) this.inboxes.delete(inbox);
    }
    return forgotten;
  }
}
