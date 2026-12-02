import { expect, it } from "vitest";
import { decodeRecord, encodeRecord } from "./amble-v2-record.js";
import { deriveSharedKey, encrypt, generateKeyPair, randomSessionBytes } from "./crypto.js";

it.each(["version", "kind", "direction", "reserved", "sequence", "short"])(
  "rejects authenticated malformed %s headers",
  (field) => {
    const a = generateKeyPair();
    const b = generateKeyPair();
    const key = deriveSharedKey(a.secretKey, b.publicKey);
    const header = new Uint8Array(field === "short" ? 43 : 44);
    header.set([2, 4, 1, 0]);
    if (field === "version") header[0] = 1;
    if (field === "kind") header[1] = 6;
    if (field === "direction") header[2] = 3;
    if (field === "reserved") header[3] = 1;
    if (field === "sequence") new DataView(header.buffer).setUint32(4, 0x200000);
    expect(() => decodeRecord(key, encrypt(key, header.buffer))).toThrow("E2EE_PROTOCOL_ERROR");
  },
);
it("rejects ciphertext tampering and unsafe send sequences", () => {
  const a = generateKeyPair();
  const b = generateKeyPair();
  const key = deriveSharedKey(a.secretKey, b.publicKey);
  const record = {
    kind: 4 as const,
    direction: 1 as const,
    sequence: 1,
    session: randomSessionBytes(),
    payload: new Uint8Array([1]),
  };
  const ciphertext = new Uint8Array(encodeRecord(key, record));
  ciphertext[ciphertext.length - 1]! ^= 1;
  expect(() => decodeRecord(key, ciphertext.buffer)).toThrow();
  expect(() => encodeRecord(key, { ...record, sequence: Number.MAX_SAFE_INTEGER + 1 })).toThrow(
    "E2EE_PROTOCOL_ERROR",
  );
});
