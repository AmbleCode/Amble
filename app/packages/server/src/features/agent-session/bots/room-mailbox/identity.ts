// Installation identity and 4-word fingerprint for Linked Rooms (Amble 0.2.7).
// Adapted from Hermes Conduit notifier/room_identity.py and sealing.py (MIT, Copyright (c) 2026 Hermes Conduit).
import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign as cryptoSign,
  verify as cryptoVerify,
} from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import path from "node:path";
import { FINGERPRINT_WORDS } from "./words.js";

export const KEY_BYTES = 32;
export const SIGNATURE_BYTES = 64;
const FINGERPRINT_LABEL = Buffer.from("amble-rooms-fingerprint-v1\n", "utf8");
const B64U_PATTERN = /^[A-Za-z0-9_-]*$/;

export class RoomIdentityError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "RoomIdentityError";
  }
}

export function b64u(value: Uint8Array): string {
  return Buffer.from(value).toString("base64url");
}

export function unb64u(value: unknown): Buffer {
  if (typeof value !== "string" || !B64U_PATTERN.test(value) || value.length % 4 === 1) {
    throw new RoomIdentityError("malformed", "malformed base64url");
  }
  const buf = Buffer.from(value, "base64url");
  if (buf.toString("base64url") !== value) {
    throw new RoomIdentityError("malformed", "non-canonical base64url");
  }
  return buf;
}

export function inboxId(signPublic: Uint8Array): string {
  return b64u(createHash("sha256").update(signPublic).digest());
}

export function fingerprintWords(signPublic: Uint8Array, sealPublic: Uint8Array): string[] {
  const digest = createHash("sha256")
    .update(FINGERPRINT_LABEL)
    .update(signPublic)
    .update(sealPublic)
    .digest();
  const bits =
    ((BigInt(digest[0]!) << 40n) |
      (BigInt(digest[1]!) << 32n) |
      (BigInt(digest[2]!) << 24n) |
      (BigInt(digest[3]!) << 16n) |
      (BigInt(digest[4]!) << 8n) |
      BigInt(digest[5]!)) >>
    4n;
  return [33n, 22n, 11n, 0n].map((shift) => FINGERPRINT_WORDS[Number((bits >> shift) & 0x7ffn)]!);
}

export function signEd25519(signingKey: Uint8Array, message: Uint8Array): Buffer {
  const key = createPrivateKey({
    key: {
      kty: "OKP",
      crv: "Ed25519",
      d: b64u(signingKey),
      x: b64u(ed25519PublicFromPrivate(signingKey)),
    },
    format: "jwk",
  });
  return cryptoSign(null, message, key);
}

function ed25519PublicFromPrivate(privateRaw: Uint8Array): Buffer {
  const pk = createPrivateKey({
    key: Buffer.concat([
      Buffer.from("302e020100300506032b657004220420", "hex"),
      Buffer.from(privateRaw),
    ]),
    format: "der",
    type: "pkcs8",
  });
  const jwk = createPublicKey(pk).export({ format: "jwk" });
  return Buffer.from(jwk.x!, "base64url");
}

export function verifyEd25519(
  signPublic: Uint8Array,
  message: Uint8Array,
  signature: Uint8Array,
): boolean {
  if (signPublic.length !== KEY_BYTES || signature.length !== SIGNATURE_BYTES) return false;
  try {
    const key = createPublicKey({
      key: { kty: "OKP", crv: "Ed25519", x: b64u(signPublic) },
      format: "jwk",
    });
    return cryptoVerify(null, message, key, signature);
  } catch {
    return false;
  }
}

export interface RoomIdentity {
  signingKey: Buffer;
  sealingKey: Buffer;
  signingPublic: Buffer;
  sealingPublic: Buffer;
  createdAt: number;
  inbox: string;
  words: string[];
  sign(message: Uint8Array): Buffer;
}

function makeIdentity(raw: {
  signingKey: Buffer;
  sealingKey: Buffer;
  signingPublic: Buffer;
  sealingPublic: Buffer;
  createdAt: number;
  words: string[];
}): RoomIdentity {
  const inbox = inboxId(raw.signingPublic);
  return {
    ...raw,
    inbox,
    sign: (message: Uint8Array) => {
      const key = createPrivateKey({
        key: {
          kty: "OKP",
          crv: "Ed25519",
          d: b64u(raw.signingKey),
          x: b64u(raw.signingPublic),
        },
        format: "jwk",
      });
      return cryptoSign(null, message, key);
    },
  };
}

interface StoredIdentity {
  v: number;
  sign_private: string;
  sign_public: string;
  seal_private: string;
  seal_public: string;
  created_at: number;
}

export async function loadOrCreateRoomIdentity(directory: string): Promise<RoomIdentity> {
  const file = path.join(directory, "identity.json");
  try {
    const text = await readFile(file, "utf8");
    const parsed = JSON.parse(text) as Partial<StoredIdentity>;
    if (
      parsed?.v !== 1 ||
      typeof parsed.sign_private !== "string" ||
      typeof parsed.sign_public !== "string" ||
      typeof parsed.seal_private !== "string" ||
      typeof parsed.seal_public !== "string" ||
      typeof parsed.created_at !== "number"
    ) {
      throw new RoomIdentityError("unreadable", `Invalid room identity file at ${file}`);
    }
    const signingKey = unb64u(parsed.sign_private);
    const signingPublic = unb64u(parsed.sign_public);
    const sealingKey = unb64u(parsed.seal_private);
    const sealingPublic = unb64u(parsed.seal_public);
    if (
      signingKey.length !== KEY_BYTES ||
      signingPublic.length !== KEY_BYTES ||
      sealingKey.length !== KEY_BYTES ||
      sealingPublic.length !== KEY_BYTES
    ) {
      throw new RoomIdentityError("unreadable", `Corrupt key sizes in ${file}`);
    }
    const words = fingerprintWords(signingPublic, sealingPublic);
    return makeIdentity({
      signingKey,
      sealingKey,
      signingPublic,
      sealingPublic,
      createdAt: parsed.created_at,
      words,
    });
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") {
      if (error instanceof RoomIdentityError) throw error;
      throw new RoomIdentityError("unreadable", `Cannot read room identity at ${file}`);
    }
  }
  const ed = generateKeyPairSync("ed25519");
  const x = generateKeyPairSync("x25519");
  const edPriv = ed.privateKey.export({ format: "jwk" });
  const edPub = ed.publicKey.export({ format: "jwk" });
  const xPriv = x.privateKey.export({ format: "jwk" });
  const xPub = x.publicKey.export({ format: "jwk" });
  const signingKey = Buffer.from(edPriv.d!, "base64url");
  const signingPublic = Buffer.from(edPub.x!, "base64url");
  const sealingKey = Buffer.from(xPriv.d!, "base64url");
  const sealingPublic = Buffer.from(xPub.x!, "base64url");
  const createdAt = Math.floor(Date.now() / 1000);
  const words = fingerprintWords(signingPublic, sealingPublic);
  const stored: StoredIdentity = {
    v: 1,
    sign_private: b64u(signingKey),
    sign_public: b64u(signingPublic),
    seal_private: b64u(sealingKey),
    seal_public: b64u(sealingPublic),
    created_at: createdAt,
  };
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const tmp = `${file}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    await writeFile(tmp, JSON.stringify(stored), { mode: 0o600, flag: "wx" });
    await rename(tmp, file);
  } catch {
    await rm(tmp, { force: true }).catch(() => undefined);
    throw new RoomIdentityError("unreadable", `Cannot write room identity at ${file}`);
  }
  return makeIdentity({
    signingKey,
    sealingKey,
    signingPublic,
    sealingPublic,
    createdAt,
    words,
  });
}
