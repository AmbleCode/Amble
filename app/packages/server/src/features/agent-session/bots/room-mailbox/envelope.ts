// Sealed signed envelopes between linked installations (Amble 0.2.7).
// Adapted from Hermes Conduit notifier/room_envelope.py and sealing.py (MIT, Copyright (c) 2026 Hermes Conduit).
import {
  createCipheriv,
  createDecipheriv,
  createPrivateKey,
  createPublicKey,
  diffieHellman,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
} from "node:crypto";
import { KEY_BYTES, b64u, inboxId, unb64u, verifyEd25519, type RoomIdentity } from "./identity.js";

export const ENVELOPE_VERSION = 1;
export const ENVELOPE_MAX_BYTES = 262_144;
export const ENVELOPE_MAX_AT = 4_102_444_800;
export const ENVELOPE_CLOCK_SKEW_S = 3_600;
export const ENVELOPE_MAX_AGE_S = 7 * 86_400 + ENVELOPE_CLOCK_SKEW_S;
const LABEL = Buffer.from("amble-rooms-envelope-v1", "utf8");
const BODY_KEY_SALT = Buffer.from("amble-rooms-envelope-v1-salt", "utf8");
const BODY_KEY_PURPOSE = Buffer.from("envelope-body", "utf8");
const LINK_ID = /^[A-Za-z0-9_-]{1,48}$/;
const INBOX_ID = /^[A-Za-z0-9_-]{43}$/;
const MESSAGE_ID = /^[A-Za-z0-9_.:-]{1,128}$/;
const KIND = /^[a-z][a-z0-9_.]{0,63}$/;
const PUBLIC_KEY = /^[A-Za-z0-9_-]{43}$/;
const NONCE_BYTES = 12;
const TAG_BYTES = 16;

export class EnvelopeError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status = 400,
  ) {
    super(message);
    this.name = "EnvelopeError";
  }
}

export interface EnvelopeHeader {
  link: string;
  sender: string;
  recipient: string;
  id: string;
  kind: string;
  at: number;
}

export interface OpenedEnvelope {
  header: EnvelopeHeader;
  body: Record<string, unknown>;
  senderSign: Buffer;
}

interface RawEnvelopeFields {
  v: number;
  link: string;
  from: string;
  to: string;
  id: string;
  kind: string;
  at: number;
  epk: string;
  nonce: string;
  ct: string;
  sig: string;
}

export function newMessageId(): string {
  return b64u(randomBytes(16));
}

function agreeX25519(privateRaw: Uint8Array, publicRaw: Uint8Array): Buffer {
  try {
    const priv = createPrivateKey({
      key: { kty: "OKP", crv: "X25519", d: b64u(privateRaw), x: b64u(x25519Public(privateRaw)) },
      format: "jwk",
    });
    const pub = createPublicKey({
      key: { kty: "OKP", crv: "X25519", x: b64u(publicRaw) },
      format: "jwk",
    });
    const shared = diffieHellman({ privateKey: priv, publicKey: pub });
    if (shared.every((byte) => byte === 0)) {
      throw new EnvelopeError("bad_key", "Public key cannot be used");
    }
    return shared;
  } catch (error) {
    if (error instanceof EnvelopeError) throw error;
    throw new EnvelopeError("bad_key", "Public key cannot be used");
  }
}

function x25519Public(privateRaw: Uint8Array): Buffer {
  const pk = createPrivateKey({
    key: Buffer.concat([
      Buffer.from("302e020100300506032b656e04220420", "hex"),
      Buffer.from(privateRaw),
    ]),
    format: "der",
    type: "pkcs8",
  });
  const jwk = createPublicKey(pk).export({ format: "jwk" });
  return Buffer.from(jwk.x!, "base64url");
}

function deriveBodyKey(shared: Uint8Array, epkRaw: Uint8Array, recipientSeal: Uint8Array): Buffer {
  const info = Buffer.concat([BODY_KEY_PURPOSE, Buffer.from("\n"), epkRaw, recipientSeal]);
  return Buffer.from(hkdfSync("sha256", shared, BODY_KEY_SALT, info, 32));
}

function aadFor(header: EnvelopeHeader, epk: string): Buffer {
  return Buffer.from(
    `${LABEL.toString("utf8")}\n${header.link}\n${header.sender}\n${header.recipient}\n${header.id}\n${header.kind}\n${header.at}\n${epk}`,
    "utf8",
  );
}

function signedBytesFor(
  header: EnvelopeHeader,
  epk: string,
  nonce: string,
  ciphertext: string,
): Buffer {
  return Buffer.concat([aadFor(header, epk), Buffer.from(`\n${nonce}\n${ciphertext}`, "utf8")]);
}

function checkHeader(header: EnvelopeHeader): void {
  if (!LINK_ID.test(header.link)) throw new EnvelopeError("malformed", "invalid link id");
  if (!INBOX_ID.test(header.sender) || !INBOX_ID.test(header.recipient)) {
    throw new EnvelopeError("malformed", "invalid inbox id");
  }
  if (!MESSAGE_ID.test(header.id)) throw new EnvelopeError("malformed", "invalid message id");
  if (!KIND.test(header.kind)) throw new EnvelopeError("malformed", "invalid kind");
  if (!Number.isSafeInteger(header.at) || header.at < 0 || header.at > ENVELOPE_MAX_AT) {
    throw new EnvelopeError("malformed", "invalid timestamp");
  }
}

function parseEnvelope(data: Uint8Array): { header: EnvelopeHeader; fields: RawEnvelopeFields } {
  if (data.length > ENVELOPE_MAX_BYTES) {
    throw new EnvelopeError("too_large", "envelope exceeds 256 KB", 413);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(data).toString("utf8"));
  } catch {
    throw new EnvelopeError("malformed", "envelope must be JSON");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new EnvelopeError("malformed", "envelope must be a JSON object");
  }
  const fields = parsed as Partial<RawEnvelopeFields>;
  if (
    fields.v !== ENVELOPE_VERSION ||
    typeof fields.link !== "string" ||
    typeof fields.from !== "string" ||
    typeof fields.to !== "string" ||
    typeof fields.id !== "string" ||
    typeof fields.kind !== "string" ||
    typeof fields.at !== "number" ||
    typeof fields.epk !== "string" ||
    typeof fields.nonce !== "string" ||
    typeof fields.ct !== "string" ||
    typeof fields.sig !== "string"
  ) {
    throw new EnvelopeError("malformed", "envelope missing required fields");
  }
  const header: EnvelopeHeader = {
    link: fields.link,
    sender: fields.from,
    recipient: fields.to,
    id: fields.id,
    kind: fields.kind,
    at: fields.at,
  };
  checkHeader(header);
  return { header, fields: fields as RawEnvelopeFields };
}

export function sealEnvelope(
  identity: RoomIdentity,
  input: {
    link: string;
    recipientSign: Uint8Array;
    recipientSeal: Uint8Array;
    messageId: string;
    kind: string;
    body: Record<string, unknown>;
    at?: number;
  },
): Buffer {
  if (input.recipientSign.length !== KEY_BYTES || input.recipientSeal.length !== KEY_BYTES) {
    throw new EnvelopeError("malformed", "recipient keys must be 32 bytes");
  }
  const header: EnvelopeHeader = {
    link: input.link,
    sender: identity.inbox,
    recipient: inboxId(input.recipientSign),
    id: input.messageId,
    kind: input.kind,
    at: input.at ?? Math.floor(Date.now() / 1000),
  };
  checkHeader(header);
  const ephemeral = generateKeyPairSync("x25519");
  const epkPriv = Buffer.from(ephemeral.privateKey.export({ format: "jwk" }).d!, "base64url");
  const epkPub = Buffer.from(ephemeral.publicKey.export({ format: "jwk" }).x!, "base64url");
  const epk = b64u(epkPub);
  const shared = agreeX25519(epkPriv, input.recipientSeal);
  const key = deriveBodyKey(shared, epkPub, input.recipientSeal);
  const nonceRaw = randomBytes(NONCE_BYTES);
  const cipher = createCipheriv("chacha20-poly1305", key, nonceRaw, { authTagLength: TAG_BYTES });
  const plaintext = Buffer.from(JSON.stringify(input.body), "utf8");
  cipher.setAAD(aadFor(header, epk), { plaintextLength: plaintext.length });
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final(), cipher.getAuthTag()]);
  const nonce = b64u(nonceRaw);
  const ciphertext = b64u(encrypted);
  const signature = identity.sign(signedBytesFor(header, epk, nonce, ciphertext));
  const wire = Buffer.from(
    JSON.stringify({
      v: ENVELOPE_VERSION,
      link: header.link,
      from: header.sender,
      to: header.recipient,
      id: header.id,
      kind: header.kind,
      at: header.at,
      epk,
      nonce,
      ct: ciphertext,
      sig: b64u(signature),
    }),
    "utf8",
  );
  if (wire.length > ENVELOPE_MAX_BYTES) {
    throw new EnvelopeError("too_large", "envelope exceeds 256 KB", 413);
  }
  return wire;
}

export function peekEnvelope(data: Uint8Array): EnvelopeHeader {
  return parseEnvelope(data).header;
}

function decryptBody(
  identity: RoomIdentity,
  header: EnvelopeHeader,
  fields: RawEnvelopeFields,
): Record<string, unknown> {
  const epkRaw = unb64u(fields.epk);
  const nonceRaw = unb64u(fields.nonce);
  const ctWithTag = unb64u(fields.ct);
  if (
    epkRaw.length !== KEY_BYTES ||
    nonceRaw.length !== NONCE_BYTES ||
    ctWithTag.length < TAG_BYTES
  ) {
    throw new EnvelopeError("malformed", "malformed sealed fields");
  }
  const shared = agreeX25519(identity.sealingKey, epkRaw);
  const key = deriveBodyKey(shared, epkRaw, identity.sealingPublic);
  const ct = ctWithTag.subarray(0, ctWithTag.length - TAG_BYTES);
  const tag = ctWithTag.subarray(ctWithTag.length - TAG_BYTES);
  try {
    const decipher = createDecipheriv("chacha20-poly1305", key, nonceRaw, {
      authTagLength: TAG_BYTES,
    });
    decipher.setAAD(aadFor(header, fields.epk), { plaintextLength: ct.length });
    decipher.setAuthTag(tag);
    const plaintext = Buffer.concat([decipher.update(ct), decipher.final()]).toString("utf8");
    const parsed = JSON.parse(plaintext) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      throw new EnvelopeError("malformed", "envelope body must be a JSON object");
    }
    return parsed as Record<string, unknown>;
  } catch (error) {
    if (error instanceof EnvelopeError) throw error;
    throw new EnvelopeError("bad_seal", "envelope failed authentication");
  }
}

export function openEnvelope(
  identity: RoomIdentity,
  data: Uint8Array,
  expectedSenderSign?: Uint8Array,
  options: { now?: number; maxAgeS?: number; maxFutureS?: number } = {},
): OpenedEnvelope {
  const { header, fields } = parseEnvelope(data);
  if (header.recipient !== identity.inbox) {
    throw new EnvelopeError("not_for_me", "envelope is for another inbox");
  }
  const signed = signedBytesFor(header, fields.epk, fields.nonce, fields.ct);
  const sigBytes = unb64u(fields.sig);
  if (expectedSenderSign) {
    if (inboxId(expectedSenderSign) !== header.sender) {
      throw new EnvelopeError("wrong_sender", "envelope sender does not match link");
    }
    if (!verifyEd25519(expectedSenderSign, signed, sigBytes)) {
      throw new EnvelopeError("bad_signature", "envelope signature invalid");
    }
  }
  const body = decryptBody(identity, header, fields);
  let resolvedSign: Buffer | undefined = expectedSenderSign
    ? Buffer.from(expectedSenderSign)
    : undefined;
  if (!resolvedSign) {
    const inner = body.sign;
    if (typeof inner !== "string" || !PUBLIC_KEY.test(inner)) {
      throw new EnvelopeError("wrong_sender", "missing inner signing key");
    }
    const candidate = unb64u(inner);
    if (candidate.length !== KEY_BYTES || inboxId(candidate) !== header.sender) {
      throw new EnvelopeError("wrong_sender", "inner signing key does not match sender inbox");
    }
    if (!verifyEd25519(candidate, signed, sigBytes)) {
      throw new EnvelopeError("bad_signature", "envelope signature invalid");
    }
    resolvedSign = candidate;
  }
  const now = options.now ?? Math.floor(Date.now() / 1000);
  const maxAge = options.maxAgeS ?? ENVELOPE_MAX_AGE_S;
  const maxFuture = options.maxFutureS ?? ENVELOPE_CLOCK_SKEW_S;
  if (header.at < now - maxAge || header.at > now + maxFuture) {
    throw new EnvelopeError("stale", "envelope timestamp outside freshness window");
  }
  return { header, body, senderSign: resolvedSign };
}
