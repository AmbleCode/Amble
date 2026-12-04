import nacl from "tweetnacl";
import { fromByteArray, toByteArray } from "base64-js";
import { randomSessionBytes } from "./crypto.js";

export function identityFromSeed(seed: string) {
  const bytes = decode(seed, 32),
    pair = nacl.sign.keyPair.fromSeed(bytes);
  return { seed, publicKey: fromByteArray(pair.publicKey) };
}
export function createSigningIdentity() {
  return identityFromSeed(fromByteArray(randomSessionBytes()));
}
export function identityAuthorityDigest(authority: string) {
  return fromByteArray(
    nacl.hash(
      Uint8Array.from(new TextEncoder().encode("lyre.client-identity.authority.v1\0" + authority)),
    ),
  );
}
export interface IdentityContext {
  host: string;
  operation: string;
  authorityDigest: string;
  publicKey: string;
  challenge: string;
  /** Present only for an owner secure-desktop enrollment. */
  secureDesktopKey?: SecureDesktopKeyContext;
  secureDesktopNonce?: string;
}

export interface SecureDesktopKeyContext {
  version: number;
  keyId: string;
  algorithm: string;
  publicKey: string;
  presence: string;
  keyProtection: string;
  attestation: string;
  attestationChain?: string[];
}

/** Canonical bytes the device key signs to prove possession at enrollment. */
export function secureDesktopPossessionMessage(input: {
  host: string;
  operation: string;
  authorityDigest: string;
  nonce: string;
  key: SecureDesktopKeyContext;
}): Uint8Array {
  return Uint8Array.from(
    new TextEncoder().encode(
      JSON.stringify([
        "amble.secure-desktop.possession.v1",
        input.host,
        input.operation,
        input.authorityDigest,
        input.nonce,
        input.key.version,
        input.key.keyId,
        input.key.algorithm,
        input.key.publicKey,
        input.key.presence,
        input.key.keyProtection,
        input.key.attestation,
        input.key.attestationChain ?? [],
      ]),
    ),
  );
}

function message(context: IdentityContext) {
  const base = [
    "lyre.client-identity.proof.v1",
    context.host,
    context.operation,
    context.authorityDigest,
    context.publicKey,
    context.challenge,
  ];
  // Only extend a signature when both fields are present, so an older proof
  // keeps its exact bytes. The host adds the same two values to its challenge.
  if (context.secureDesktopKey && context.secureDesktopNonce)
    base.push(
      JSON.stringify([
        context.secureDesktopKey.version,
        context.secureDesktopKey.keyId,
        context.secureDesktopKey.algorithm,
        context.secureDesktopKey.publicKey,
        context.secureDesktopKey.presence,
        context.secureDesktopKey.keyProtection,
        context.secureDesktopKey.attestation,
        context.secureDesktopKey.attestationChain ?? [],
        context.secureDesktopNonce,
      ]),
    );
  return Uint8Array.from(new TextEncoder().encode(JSON.stringify(base)));
}
export function signClientIdentity(seed: string, context: IdentityContext) {
  const key = nacl.sign.keyPair.fromSeed(decode(seed, 32));
  if (fromByteArray(key.publicKey) !== context.publicKey)
    throw new Error("PAIRING_IDENTITY_DENIED");
  return fromByteArray(nacl.sign.detached(message(context), key.secretKey));
}
export function verifyClientIdentity(context: IdentityContext, signature: string) {
  try {
    return nacl.sign.detached.verify(
      message(context),
      decode(signature, 64),
      decode(context.publicKey, 32),
    );
  } catch {
    return false;
  }
}
function decode(value: string, length: number) {
  const result = toByteArray(value);
  if (result.length !== length || fromByteArray(result) !== value)
    throw new Error("PAIRING_IDENTITY_DENIED");
  return result;
}
function assertChallenge(
  value: IdentityContext & { type?: unknown },
  expected: { operation: string; authorityDigest: string; publicKey: string },
  host: string,
  secureDesktop?: SecureDesktopKeyContext,
) {
  const expectedKeys = [
    "type",
    "operation",
    "authorityDigest",
    "publicKey",
    "host",
    "challenge",
    ...(secureDesktop ? ["secureDesktopKey", "secureDesktopNonce"] : []),
  ]
    .sort()
    .join();
  if (
    Object.keys(value).sort().join() !== expectedKeys ||
    value.type !== "lyre.identity.challenge" ||
    value.host !== host ||
    value.operation !== expected.operation ||
    value.authorityDigest !== expected.authorityDigest ||
    value.publicKey !== expected.publicKey
  )
    throw new Error("PAIRING_IDENTITY_DENIED");
  decode(value.challenge, 32);
  if (!secureDesktop) return;
  if (!value.secureDesktopKey || !value.secureDesktopNonce)
    throw new Error("PAIRING_IDENTITY_DENIED");
  if (JSON.stringify(value.secureDesktopKey) !== JSON.stringify(secureDesktop))
    throw new Error("PAIRING_IDENTITY_DENIED");
  decode(value.secureDesktopNonce, 32);
}

export async function performIdentityOperation(
  exchange: (input: unknown) => Promise<unknown>,
  identity: { seed: string; publicKey: string },
  host: string,
  operation: string,
  authority: string,
  input: Record<string, unknown>,
  options: {
    expectLinked?: boolean;
    /** Owner secure-desktop enrollment: descriptor plus a possession signer. */
    secureDesktop?: {
      key: SecureDesktopKeyContext;
      signPossession(message: Uint8Array): string;
    };
  } = {},
) {
  const expected = {
    operation,
    authorityDigest: identityAuthorityDigest(authority),
    publicKey: identity.publicKey,
    ...(options.secureDesktop ? { secureDesktopKey: options.secureDesktop.key } : {}),
  };
  const raw = await exchange({ type: "lyre.identity.challenge", ...expected });
  identityDenial(raw);
  if (!raw || typeof raw !== "object") throw new Error("PAIRING_IDENTITY_REQUIRED");
  const value = raw as IdentityContext & { type?: unknown };
  assertChallenge(value, expected, host, options.secureDesktop?.key);
  const possession = options.secureDesktop
    ? {
        secureDesktopPossession: {
          signature: options.secureDesktop.signPossession(
            secureDesktopPossessionMessage({
              host,
              operation,
              authorityDigest: expected.authorityDigest,
              nonce: value.secureDesktopNonce!,
              key: options.secureDesktop.key,
            }),
          ),
        },
      }
    : {};
  const result = await exchange({
    ...input,
    identity: { signature: signClientIdentity(identity.seed, value) },
    ...possession,
  });
  identityDenial(result);
  if (
    options.expectLinked !== false &&
    operation.endsWith(".link") &&
    (!result ||
      typeof result !== "object" ||
      (result as { linked?: unknown }).linked !== true ||
      Object.keys(result).length !== 1)
  )
    throw new Error("PAIRING_IDENTITY_DENIED");
  return result;
}
function identityDenial(raw: unknown) {
  if (!raw || typeof raw !== "object") return;
  // Every `lyre.identity.denied` envelope is the host's verdict, never the
  // operation's result. Preserve a bounded code so admission states (rate limit,
  // expired code, account mismatch) stay distinguishable; malformed evidence
  // fails closed to the generic admission denial instead of a schema error.
  if ((raw as { type?: unknown }).type !== "lyre.identity.denied") return;
  const code = (raw as { code?: unknown }).code;
  if (typeof code === "string" && /^[A-Z][A-Z0-9_]{2,63}$/.test(code)) throw new Error(code);
  throw new Error("OWNER_ADMISSION_DENIED");
}
