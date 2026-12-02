import { SRPClientSession, SRPServerSession, SRPParameters, SRPRoutines } from "tssrp6a";

// Nearby v1 has always used this 2048-bit SRP-6a group (including v0.1.6).
// The former 3072 lookup was absent in tssrp6a 3.0.0 and selected its default.
// Keep the 768-digit wire padding; a new suite requires authenticated versioning.
// The context binds the host pin and permissions. See ADR-0016's 2026-10-09 correction.
const SRP_V1_GROUP_BITS = 2048;
const SRP_V1_GENERATOR = 2n;
const SRP_V1_MODULUS = BigInt(
  "0xAC6BDB41324A9A9BF166DE5E1389582FAF72B6651987EE07FC3192943DB56050A" +
    "37329CBB4A099ED8193E0757767A13DD52312AB4B03310DCD7F48A9DA04FD50E" +
    "8083969EDB767B0CF6095179A163AB3661A05FBD5FAAAE82918A9962F0B93B855" +
    "F97993EC975EEAA80D740ADBF4FF747359D041D5C33EA71D281E446B14773BCA" +
    "97B43A23FB801676BD207A436C6481F1D2B9078717461A5B9D32E688F877485" +
    "44523B524B0D57D5EA77A2775D2ECFA032CFBDBF52FB3786160279004E57AE6" +
    "AF874E7303CE53299CCC041C7BC308D82A5698F3A8D0C38271AE35F8E9DBFBB" +
    "694B5C803D89F7AE435DE236D525F54759B65E372FCD68EF20FA7111F9E4AFF73",
);
const SRP_V1_SHA512_ABC =
  "ddaf35a193617abacc417349ae20413112e6fa4e89a97ea20a9eeee64b55d39a" +
  "2192992a274fc1a836ba3c23a3feebbd454d4423643ce80e2a9ac94fa54ca49f";
function suiteError() {
  return new Error(
    "OWNER_INVITATION_DENIED: Nearby SRP v1 requires the pinned 2048-bit group, g=2 and SHA-512",
  );
}
const group = SRPParameters.PrimeGroup[SRP_V1_GROUP_BITS];
const hash = SRPParameters.H.SHA512;
// Check before construction so an absent group cannot activate a library default.
if (
  !group ||
  typeof group.N !== "bigint" ||
  group.N.toString(2).length !== SRP_V1_GROUP_BITS ||
  group.N !== SRP_V1_MODULUS ||
  group.g !== SRP_V1_GENERATOR ||
  typeof hash !== "function"
) {
  throw suiteError();
}
const parameters = new SRPParameters(group, hash);
if (
  parameters.NBits !== SRP_V1_GROUP_BITS ||
  parameters.primeGroup.N !== SRP_V1_MODULUS ||
  parameters.primeGroup.g !== SRP_V1_GENERATOR ||
  parameters.H !== hash
) {
  throw suiteError();
}
let suiteValidation: Promise<void> | undefined;
function requireSuite(): Promise<void> {
  // Validate the platform hash on first use, before any salt or ephemeral value.
  suiteValidation ??= (async () => {
    try {
      const digest = new Uint8Array(await parameters.H(new TextEncoder().encode("abc").buffer));
      const actual = Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
      if (actual !== SRP_V1_SHA512_ABC) throw suiteError();
    } catch {
      throw suiteError();
    }
  })();
  return suiteValidation;
}
class NearbyRoutines extends SRPRoutines {
  override computeIdentityHash(identity: string, password: string): Promise<ArrayBuffer> {
    return this.hash(new TextEncoder().encode(`${identity}:${password}`).buffer);
  }
}
const routines = new NearbyRoutines(parameters);
const hex = (value: bigint, width: number) => value.toString(16).padStart(width, "0");
function number(value: string, width: number): bigint {
  if (value.length !== width || !/^[0-9a-f]+$/.test(value))
    throw new Error("OWNER_INVITATION_DENIED");
  return BigInt(`0x${value}`);
}
function publicValue(value: string): bigint {
  const result = number(value, 768);
  if (result <= 0n || result >= parameters.primeGroup.N) throw new Error("OWNER_INVITATION_DENIED");
  return result;
}
function requireCode(code: string) {
  if (!/^\d{6}$/.test(code)) throw new Error("OWNER_INVITATION_DENIED");
}
export async function createNearbyVerifier(context: string, code: string) {
  requireCode(code);
  await requireSuite();
  const salt = await routines.generateRandomSalt(32);
  const verifier = routines.computeVerifier(await routines.computeX(context, salt, code));
  return { salt, verifier };
}
export async function startNearbyServer(
  context: string,
  record: { salt: bigint; verifier: bigint },
) {
  await requireSuite();
  const session = await new SRPServerSession(routines).step1(context, record.salt, record.verifier);
  return {
    salt: hex(record.salt, 64),
    B: hex(session.B, 768),
    async finish(A: string, M1: string) {
      return hex(await session.step2(publicValue(A), number(M1, 128)), 128);
    },
  };
}
export async function startNearbyClient(context: string, code: string, salt: string, B: string) {
  requireCode(code);
  await requireSuite();
  const first = await new SRPClientSession(routines).step1(context, code);
  const session = await first.step2(number(salt, 64), publicValue(B));
  return {
    A: hex(session.A, 768),
    M1: hex(session.M1, 128),
    verify: (M2: string) => session.step3(number(M2, 128)),
  };
}
