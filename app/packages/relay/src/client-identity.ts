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
      Uint8Array.from(new TextEncoder().encode("amble.client-identity.authority.v1\0" + authority)),
    ),
  );
}
export interface IdentityContext {
  host: string;
  operation: string;
  authorityDigest: string;
  publicKey: string;
  challenge: string;
}
function message(context: IdentityContext) {
  return Uint8Array.from(
    new TextEncoder().encode(
      JSON.stringify([
        "amble.client-identity.proof.v1",
        context.host,
        context.operation,
        context.authorityDigest,
        context.publicKey,
        context.challenge,
      ]),
    ),
  );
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
export async function performIdentityOperation(
  exchange: (input: unknown) => Promise<unknown>,
  identity: { seed: string; publicKey: string },
  host: string,
  operation: string,
  authority: string,
  input: Record<string, unknown>,
  options: { expectLinked?: boolean } = {},
) {
  const expected = {
    operation,
    authorityDigest: identityAuthorityDigest(authority),
    publicKey: identity.publicKey,
  };
  const raw = await exchange({ type: "amble.identity.challenge", ...expected });
  identityDenial(raw);
  if (!raw || typeof raw !== "object") throw new Error("PAIRING_IDENTITY_REQUIRED");
  const value = raw as IdentityContext & { type?: unknown };
  if (
    Object.keys(value).sort().join() !==
      ["type", "operation", "authorityDigest", "publicKey", "host", "challenge"].sort().join() ||
    value.type !== "amble.identity.challenge" ||
    value.host !== host ||
    value.operation !== operation ||
    value.authorityDigest !== expected.authorityDigest ||
    value.publicKey !== identity.publicKey
  )
    throw new Error("PAIRING_IDENTITY_DENIED");
  decode(value.challenge, 32);
  const result = await exchange({
    ...input,
    identity: { signature: signClientIdentity(identity.seed, value) },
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
  // Every `amble.identity.denied` envelope is the host's verdict, never the
  // operation's result. Preserve a bounded code so admission states (rate limit,
  // expired code, account mismatch) stay distinguishable; malformed evidence
  // fails closed to the generic admission denial instead of a schema error.
  if ((raw as { type?: unknown }).type !== "amble.identity.denied") return;
  const code = (raw as { code?: unknown }).code;
  if (typeof code === "string" && /^[A-Z][A-Z0-9_]{2,63}$/.test(code)) throw new Error(code);
  throw new Error("OWNER_ADMISSION_DENIED");
}
