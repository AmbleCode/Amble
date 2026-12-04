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
  secureDesktopEnrollment?: SecureDesktopEnrollmentContext;
  secureDesktopNonce?: string;
  secureDesktopWorkerIdentity?: string;
  secureDesktopOwnerSid?: string;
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

export interface SecureDesktopEnrollmentContext {
  deviceId: string;
  label: string;
  mode: "control" | "view";
  key: SecureDesktopKeyContext;
}

/**
 * The one canonical possession transcript, byte-for-byte the same array as the
 * protocol helper. JSON array positions are length-safe; never concatenate.
 */
export function secureDesktopPossessionMessage(input: {
  enrollNonce: string;
  workerIdentityPub: string;
  keyId: string;
  algorithm: string;
  publicKey: string;
  mode: "control" | "view";
  ownerSid: string;
  label: string;
  deviceId: string;
}): Uint8Array {
  return Uint8Array.from(
    new TextEncoder().encode(
      JSON.stringify([
        "amble.secure-desktop.enrollment.v2",
        input.enrollNonce,
        input.workerIdentityPub,
        input.keyId,
        input.algorithm,
        input.publicKey,
        input.mode,
        input.ownerSid,
        input.label,
        input.deviceId,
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
  // Only extend a signature when the host supplied the enrollment transcript
  // fields, so an older proof keeps its exact bytes.
  if (context.secureDesktopEnrollment && context.secureDesktopNonce)
    base.push(
      JSON.stringify([
        context.secureDesktopEnrollment.deviceId,
        context.secureDesktopEnrollment.label,
        context.secureDesktopEnrollment.mode,
        context.secureDesktopEnrollment.key.version,
        context.secureDesktopEnrollment.key.keyId,
        context.secureDesktopEnrollment.key.algorithm,
        context.secureDesktopEnrollment.key.publicKey,
        context.secureDesktopEnrollment.key.presence,
        context.secureDesktopEnrollment.key.keyProtection,
        context.secureDesktopEnrollment.key.attestation,
        context.secureDesktopEnrollment.key.attestationChain ?? [],
        context.secureDesktopNonce,
        context.secureDesktopWorkerIdentity ?? "",
        context.secureDesktopOwnerSid ?? "",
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
  enrollment?: SecureDesktopEnrollmentContext,
) {
  const expectedKeys = [
    "type",
    "operation",
    "authorityDigest",
    "publicKey",
    "host",
    "challenge",
    ...(enrollment
      ? [
          "secureDesktopEnrollment",
          "secureDesktopNonce",
          "secureDesktopWorkerIdentity",
          "secureDesktopOwnerSid",
        ]
      : []),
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
  if (!enrollment) return;
  if (
    !value.secureDesktopEnrollment ||
    !value.secureDesktopNonce ||
    !value.secureDesktopWorkerIdentity ||
    !value.secureDesktopOwnerSid
  )
    throw new Error("PAIRING_IDENTITY_DENIED");
  if (JSON.stringify(value.secureDesktopEnrollment) !== JSON.stringify(enrollment))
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
      enrollment: SecureDesktopEnrollmentContext;
      workerIdentity: string;
      ownerSid: string;
      signPossession(message: Uint8Array): string;
    };
  } = {},
) {
  const expected = {
    operation,
    authorityDigest: identityAuthorityDigest(authority),
    publicKey: identity.publicKey,
    ...(options.secureDesktop ? { secureDesktopEnrollment: options.secureDesktop.enrollment } : {}),
  };
  const raw = await exchange({ type: "lyre.identity.challenge", ...expected });
  identityDenial(raw);
  if (!raw || typeof raw !== "object") throw new Error("PAIRING_IDENTITY_REQUIRED");
  const value = raw as IdentityContext & { type?: unknown };
  assertChallenge(value, expected, host, options.secureDesktop?.enrollment);
  const possession = options.secureDesktop
    ? {
        secureDesktopPossession: {
          signature: options.secureDesktop.signPossession(
            secureDesktopPossessionMessage({
              enrollNonce: value.secureDesktopNonce!,
              workerIdentityPub: options.secureDesktop.workerIdentity,
              keyId: options.secureDesktop.enrollment.key.keyId,
              algorithm: options.secureDesktop.enrollment.key.algorithm,
              publicKey: options.secureDesktop.enrollment.key.publicKey,
              mode: options.secureDesktop.enrollment.mode,
              ownerSid: options.secureDesktop.ownerSid,
              label: options.secureDesktop.enrollment.label,
              deviceId: options.secureDesktop.enrollment.deviceId,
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
