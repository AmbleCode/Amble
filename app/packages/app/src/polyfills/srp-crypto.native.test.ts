import { createHash } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import { SRPParameters, SRPRoutines } from "tssrp6a";
import transcript from "../../../relay/src/nearby-pairing.transcript.json";

// ExpoCrypto's iOS digest function takes TypedArray, even though its public
// BufferSource type also permits ArrayBuffer. Keep that native boundary strict.
vi.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: {
    SHA1: "SHA-1",
    SHA256: "SHA-256",
    SHA384: "SHA-384",
    SHA512: "SHA-512",
  },
  getRandomValues: (bytes: Uint8Array) => bytes,
  digest: async (algorithm: string, bytes: ArrayBufferView) => {
    if (!ArrayBuffer.isView(bytes) || bytes instanceof DataView)
      throw new TypeError("Given argument is not a TypedArray");
    const digest = createHash(algorithm.replace("-", "").toLowerCase())
      .update(new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength))
      .digest();
    return Uint8Array.from(digest).buffer;
  },
}));

import { crossEnvCrypto } from "./srp-crypto.native";

const originalSHA512 = SRPParameters.H.SHA512;
afterEach(() => {
  SRPParameters.H.SHA512 = originalSHA512;
  vi.restoreAllMocks();
  vi.resetModules();
});

test.each(["SHA1", "SHA256", "SHA384", "SHA512"] as const)(
  "hashes ArrayBuffer input through the native TypedArray contract: %s",
  async (algorithm) => {
    const input = new TextEncoder().encode("abc").buffer;
    expect(Buffer.from(await crossEnvCrypto.hashFunctions[algorithm](input))).toEqual(
      createHash(algorithm.toLowerCase()).update("abc").digest(),
    );
  },
);

test.each(["typed array", "data view"] as const)(
  "hashes only the requested offset and length: %s",
  async (kind) => {
    const backing = new Uint8Array([0xff, 0x61, 0x62, 0x63, 0xfe]);
    const input =
      kind === "typed array" ? backing.subarray(1, 4) : new DataView(backing.buffer, 1, 3);
    expect(Buffer.from(await crossEnvCrypto.hashFunctions.SHA512(input))).toEqual(
      createHash("sha512").update("abc").digest(),
    );
    expect([...backing]).toEqual([0xff, 0x61, 0x62, 0x63, 0xfe]);
  },
);

test("native hashing preserves every v0.1.6 SRP proof byte and rejects the wrong code", async () => {
  SRPParameters.H.SHA512 = crossEnvCrypto.hashFunctions.SHA512;
  vi.spyOn(SRPRoutines.prototype, "generateRandomSalt").mockResolvedValue(
    BigInt(`0x${transcript.salt}`),
  );
  vi.spyOn(SRPRoutines.prototype, "generatePrivateValue")
    .mockReturnValueOnce(BigInt(`0x${transcript.b}`))
    .mockReturnValueOnce(BigInt(`0x${transcript.a}`));
  const { createNearbyVerifier, startNearbyServer, startNearbyClient } =
    await import("@getpaseo/relay/nearby-pairing");
  const record = await createNearbyVerifier(transcript.context, transcript.code);
  expect(record.verifier.toString(16)).toBe(transcript.verifier);
  const server = await startNearbyServer(transcript.context, record);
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
  const otherServer = await startNearbyServer(transcript.context, record);
  const wrongClient = await startNearbyClient(
    transcript.context,
    transcript.code === "000000" ? "000001" : "000000",
    otherServer.salt,
    otherServer.B,
  );
  await expect(otherServer.finish(wrongClient.A, wrongClient.M1)).rejects.toThrow();
});
