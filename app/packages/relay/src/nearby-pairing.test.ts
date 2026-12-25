import { createHash } from "node:crypto";
import { SRPClientSession, SRPServerSession, SRPParameters, SRPRoutines } from "tssrp6a";
import { afterEach, expect, test, vi } from "vitest";
import { createNearbyVerifier, startNearbyServer, startNearbyClient } from "./nearby-pairing.js";
import transcript from "./nearby-pairing.transcript.json";

afterEach(() => {
  vi.restoreAllMocks();
  vi.doUnmock("tssrp6a");
  vi.resetModules();
});

function fixedInputs() {
  vi.spyOn(SRPRoutines.prototype, "generateRandomSalt").mockResolvedValue(
    BigInt(`0x${transcript.salt}`),
  );
  vi.spyOn(SRPRoutines.prototype, "generatePrivateValue")
    .mockReturnValueOnce(BigInt(`0x${transcript.b}`))
    .mockReturnValueOnce(BigInt(`0x${transcript.a}`));
}

test("Nearby v1 constructs the effective 2048-bit group with g=2 and SHA-512", async () => {
  const salt = vi.spyOn(SRPRoutines.prototype, "generateRandomSalt");
  salt.mockImplementation(async function (this: SRPRoutines) {
    const parameters = this.parameters;
    expect(parameters.NBits).toBe(2048);
    expect(parameters.primeGroup.N.toString(2)).toHaveLength(2048);
    expect(parameters.primeGroup.N).toBe(SRPParameters.PrimeGroup[2048].N);
    expect(parameters.primeGroup.g).toBe(2n);
    expect(parameters.H).toBe(SRPParameters.H.SHA512);
    expect(Buffer.from(await parameters.H(new TextEncoder().encode("abc").buffer))).toEqual(
      createHash("sha512").update("abc").digest(),
    );
    return BigInt(`0x${transcript.salt}`);
  });
  await createNearbyVerifier(transcript.context, transcript.code);
  expect(salt).toHaveBeenCalledOnce();
});

// The context string below is an opaque test input that keeps the captured bytes valid.
// Captured from git show 2cfe825b8:app/packages/relay/src/nearby-pairing.ts,
// byte-identical to v0.1.6 source 62f375566. Only salt and a/b are fixed;
// hashing, arithmetic, evidence generation and verification use the real library.
test("matches every byte of the pre-correction v0.1.6 transcript", async () => {
  fixedInputs();
  const record = await createNearbyVerifier(transcript.context, transcript.code);
  expect(record.salt.toString(16).padStart(64, "0")).toBe(transcript.salt);
  expect(record.verifier.toString(16)).toBe(transcript.verifier);
  const server = await startNearbyServer(transcript.context, record);
  expect(server.salt).toBe(transcript.salt);
  expect(server.B).toBe(transcript.B);
  const client = await startNearbyClient(
    transcript.context,
    transcript.code,
    server.salt,
    server.B,
  );
  expect(client.A).toBe(transcript.A);
  expect(client.M1).toBe(transcript.M1);
  const proof = await server.finish(client.A, client.M1);
  expect(proof).toBe(transcript.M2);
  await expect(client.verify(proof)).resolves.toBeUndefined();
  expect(client.A).toHaveLength(768);
  expect(server.B).toHaveLength(768);
  expect(client.A.slice(0, 256)).toBe("0".repeat(256));
  expect(server.B.slice(0, 256)).toBe("0".repeat(256));
});

class LegacyRoutines extends SRPRoutines {
  override computeIdentityHash(identity: string, password: string): Promise<ArrayBuffer> {
    return this.hash(new TextEncoder().encode(`${identity}:${password}`).buffer);
  }
}

test.each(["current host", "current client"])(
  "mutual proofs work with the v0.1.6 defaulted suite: %s",
  async (direction) => {
    fixedInputs();
    // Reproduce the old missing-group constructor default, without changing source.
    const legacy = new LegacyRoutines(new SRPParameters(undefined, SRPParameters.H.SHA512));
    const record = {
      salt: BigInt(`0x${transcript.salt}`),
      verifier: BigInt(`0x${transcript.verifier}`),
    };
    if (direction === "current host") {
      const server = await startNearbyServer(transcript.context, record);
      const first = await new SRPClientSession(legacy).step1(transcript.context, transcript.code);
      const client = await first.step2(record.salt, BigInt(`0x${server.B}`));
      expect(client.A.toString(16).padStart(768, "0")).toBe(transcript.A);
      expect(client.M1.toString(16).padStart(128, "0")).toBe(transcript.M1);
      const proof = await server.finish(transcript.A, transcript.M1);
      expect(proof).toBe(transcript.M2);
      await expect(client.step3(BigInt(`0x${proof}`))).resolves.toBeUndefined();
    } else {
      const server = await new SRPServerSession(legacy).step1(
        transcript.context,
        record.salt,
        record.verifier,
      );
      expect(server.B.toString(16).padStart(768, "0")).toBe(transcript.B);
      const client = await startNearbyClient(
        transcript.context,
        transcript.code,
        transcript.salt,
        transcript.B,
      );
      const proof = await server.step2(BigInt(`0x${client.A}`), BigInt(`0x${client.M1}`));
      expect(proof.toString(16).padStart(128, "0")).toBe(transcript.M2);
      await expect(client.verify(transcript.M2)).resolves.toBeUndefined();
    }
  },
);

test.each(["missing group", "wrong N bits", "different 2048-bit N", "wrong g", "missing hash"])(
  "fails closed at construction: %s",
  async (change) => {
    const actual = await vi.importActual<typeof import("tssrp6a")>("tssrp6a");
    const group = { ...actual.SRPParameters.PrimeGroup[2048] };
    if (change === "wrong N bits") group.N = 23n;
    if (change === "different 2048-bit N") group.N -= 2n;
    if (change === "wrong g") group.g = 5n;
    const groups: typeof actual.SRPParameters.PrimeGroup = {
      ...actual.SRPParameters.PrimeGroup,
      2048: group,
    };
    const hashes = { ...actual.SRPParameters.H };
    if (change === "missing group") delete groups[2048];
    if (change === "missing hash") delete hashes.SHA512;
    vi.doMock("tssrp6a", () => ({
      ...actual,
      SRPParameters: class extends actual.SRPParameters {
        static PrimeGroup = groups;
        static H = hashes;
      },
    }));
    await expect(import("./nearby-pairing.js")).rejects.toThrow(
      "OWNER_INVITATION_DENIED: Nearby SRP v1 requires the pinned 2048-bit group, g=2 and SHA-512",
    );
  },
);

test.each(["wrong hash", "hash failure"])("fails closed on first use: %s", async (change) => {
  const actual = await vi.importActual<typeof import("tssrp6a")>("tssrp6a");
  const salt = vi.spyOn(actual.SRPRoutines.prototype, "generateRandomSalt");
  const privateValue = vi.spyOn(actual.SRPRoutines.prototype, "generatePrivateValue");
  vi.doMock("tssrp6a", () => ({
    ...actual,
    SRPParameters: class extends actual.SRPParameters {
      static H = {
        SHA512:
          change === "wrong hash"
            ? actual.SRPParameters.H.SHA256
            : async () => {
                throw new Error("backend unavailable");
              },
      };
    },
  }));
  const nearby = await import("./nearby-pairing.js");
  const error =
    "OWNER_INVITATION_DENIED: Nearby SRP v1 requires the pinned 2048-bit group, g=2 and SHA-512";
  await expect(nearby.createNearbyVerifier(transcript.context, transcript.code)).rejects.toThrow(
    error,
  );
  await expect(
    nearby.startNearbyServer(transcript.context, { salt: 1n, verifier: 1n }),
  ).rejects.toThrow(error);
  await expect(
    nearby.startNearbyClient(transcript.context, transcript.code, transcript.salt, transcript.B),
  ).rejects.toThrow(error);
  expect(salt).not.toHaveBeenCalled();
  expect(privateValue).not.toHaveBeenCalled();
});

const context = "lyre-owner-nearby-v1/host/pin/permissions";
test("SRP verifies the code and host context in both directions without sending the code", async () => {
  const server = await startNearbyServer(context, await createNearbyVerifier(context, "123456"));
  const client = await startNearbyClient(context, "123456", server.salt, server.B);
  const proof = await server.finish(client.A, client.M1);
  await expect(client.verify(proof)).resolves.toBeUndefined();
  expect(Object.keys(client)).toEqual(["A", "M1", "verify"]);
  expect(JSON.stringify([server, client, proof])).not.toContain('"123456"');
});
test.each(["wrong code", "changed pin", "changed permissions"])(
  "SRP rejects %s",
  async (change) => {
    const server = await startNearbyServer(context, await createNearbyVerifier(context, "123456"));
    const client = await startNearbyClient(
      change === "wrong code" ? context : context + change,
      change === "wrong code" ? "654321" : "123456",
      server.salt,
      server.B,
    );
    await expect(server.finish(client.A, client.M1)).rejects.toThrow();
  },
);
test("a forged host proof and a proof replayed into another session fail", async () => {
  const record = await createNearbyVerifier(context, "123456");
  const server = await startNearbyServer(context, record);
  const client = await startNearbyClient(context, "123456", server.salt, server.B);
  await expect(client.verify("0".repeat(128))).rejects.toThrow();
  const other = await startNearbyServer(context, record);
  await expect(other.finish(client.A, client.M1)).rejects.toThrow();
});
test.each(["0".repeat(768), "f".repeat(768), "a".repeat(769), "-1", "NaN"])(
  "rejects malformed public values before a proof (%s)",
  async (B) => {
    await expect(startNearbyClient(context, "123456", "a".repeat(64), B)).rejects.toThrow(
      "OWNER_INVITATION_DENIED",
    );
  },
);
