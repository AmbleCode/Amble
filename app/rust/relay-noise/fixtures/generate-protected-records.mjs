// Writes protected-records.json from the TypeScript implementation, the
// reference for wire compatibility. Run from the app directory:
//   node --import tsx rust/relay-noise/fixtures/generate-protected-records.mjs
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { CipherState } from "../../../packages/relay/src/noise/index.ts";
import {
  decodeProtectedRecord,
  encodeProtectedRecord,
  MAX_CHUNK_DATA_BYTES as MAX,
  protectedRecordByteLength,
} from "../../../packages/relay/src/protected-records.ts";

const KEY = new Uint8Array(32).map((_, i) => i + 1);
const EMPTY = new Uint8Array(0);
const hex = (bytes) => Buffer.from(bytes).toString("hex");
const sha256 = (bytes) => createHash("sha256").update(bytes).digest("hex");
const frameOf = (length) => new Uint8Array(length).map((_, i) => (i * 7 + 3) & 0xff);
const concat = (...parts) => new Uint8Array(Buffer.concat(parts.map((part) => Buffer.from(part))));

function cipher(nonce = 0n) {
  const state = new CipherState();
  state.initializeKey(KEY.slice(), nonce);
  return state;
}

// Each session encodes its frames in order under one sender.
const sessions = [
  {
    startNonce: 0n,
    frames: [
      ["text", 0],
      ["binary", 0],
      ["binary", 100],
      ["text", 20],
    ],
  },
  {
    startNonce: 0n,
    frames: [
      ["text", MAX],
      ["binary", MAX + 1],
      ["text", MAX * 3],
    ],
  },
  {
    startNonce: 0n,
    frames: [
      ["binary", MAX * 3 + 17],
      ["text", 1],
    ],
  },
  // All eight counter bytes distinct, to pin the little-endian nonce layout.
  {
    startNonce: 0x0102030405060708n,
    frames: [
      ["binary", 33],
      ["text", MAX + 9],
    ],
  },
  {
    startNonce: (1n << 64n) - 3n,
    frames: [
      ["binary", 5],
      ["binary", 6],
    ],
  },
].map(({ startNonce, frames }) => {
  const sender = cipher(startNonce);
  return {
    startNonce: startNonce.toString(),
    records: frames.map(([kind, length]) => {
      const record = encodeProtectedRecord(kind, frameOf(length), sender);
      return {
        kind,
        length,
        recordLength: record.byteLength,
        sha256: sha256(record),
        ...(record.byteLength <= 256 ? { hex: hex(record) } : {}),
      };
    }),
  };
});

// Malformed records described as chunk plaintexts, so the fixture stays small.
const chunk = (kind, flags, total, dataLength) => ({ kind, flags, total, dataLength });
function chunkBytes({ kind, flags, total, dataLength }, sender) {
  const plaintext = new Uint8Array(6 + dataLength);
  plaintext[0] = kind;
  plaintext[1] = flags;
  new DataView(plaintext.buffer).setUint32(2, total);
  plaintext.set(frameOf(dataLength), 6);
  const ciphertext = sender.encryptWithAd(EMPTY, plaintext);
  return concat([ciphertext.byteLength >> 8, ciphertext.byteLength & 0xff], ciphertext);
}

const two = MAX + 1;
const forgedCases = [
  ["reserved flag", chunk(0, 7, 1, 1)],
  ["reserved flag before invalid kind", chunk(2, 7, 1, 1)],
  ["invalid kind", chunk(2, 3, 1, 1)],
  ["no first flag", chunk(0, 2, 1, 1)],
  ["length mismatch", chunk(0, 3, 2, 1)],
  ["huge claimed length", chunk(1, 1, 0xffffffff, 1)],
  ["single chunk without final", chunk(0, 1, 1, 1)],
  ["repeated first", chunk(0, 1, two, MAX), chunk(0, 3, two, 1)],
  ["changed kind", chunk(0, 1, two, MAX), chunk(1, 2, two, 1)],
  ["changed length", chunk(0, 1, two, MAX), chunk(0, 2, two + 1, 2)],
  ["changed length, record size intact", chunk(0, 1, two, MAX), chunk(0, 2, two + 1, 1)],
  ["final missing on last", chunk(0, 1, two, MAX), chunk(0, 0, two, 1)],
  ["final set early", chunk(0, 3, two, MAX), chunk(0, 2, two, 1)],
  ["short first chunk", chunk(0, 1, two, MAX - 1), chunk(0, 2, two, 2)],
  ["chunk after final", chunk(0, 1, MAX, MAX), chunk(0, 2, MAX, 0)],
  ["chunk after complete frame", chunk(0, 3, 30, 30), chunk(0, 2, 30, 0)],
];

// Malformed records given as raw bytes.
const good = encodeProtectedRecord("text", frameOf(3), cipher());
const tampered = good.slice();
tampered[tampered.length - 1] ^= 1;
const rawCases = [
  ["empty", EMPTY],
  ["one byte", new Uint8Array([0])],
  ["chunk length too small", concat([0, 21], new Uint8Array(21))],
  ["chunk length zero", new Uint8Array([0, 0])],
  ["chunk body truncated", good.subarray(0, good.length - 1)],
  ["trailing byte", concat(good, [0])],
  ["bad tag", tampered],
  ["two records", concat(good, good)],
];

function outcome(bytes) {
  const receiver = cipher();
  try {
    decodeProtectedRecord(bytes, receiver);
  } catch (error) {
    return { error: error.message, receiverNonce: receiver.nonce().toString() };
  }
  throw new Error("case unexpectedly decoded");
}

const errors = [
  ...forgedCases.map(([name, ...chunks]) => {
    const sender = cipher();
    const bytes = concat(...chunks.map((c) => chunkBytes(c, sender)));
    return Object.assign({ name, chunks, sha256: sha256(bytes) }, outcome(bytes));
  }),
  ...rawCases.map(([name, bytes]) => Object.assign({ name, hex: hex(bytes) }, outcome(bytes))),
];

const lengths = [0, 1, MAX - 1, MAX, MAX + 1, MAX * 2, 0xffffffff].map((frame) => [
  frame,
  protectedRecordByteLength(frame),
]);

writeFileSync(
  new URL("./protected-records.json", import.meta.url),
  `${JSON.stringify({ lengths, sessions, errors }, null, 2)}\n`,
);
