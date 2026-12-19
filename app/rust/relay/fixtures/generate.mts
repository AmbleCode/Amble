// Regenerates vectors.json from the TypeScript relay, the reference implementation.
// Run from the repository's app/ directory:
//   npx tsx rust/relay/fixtures/generate.mts
// Randomness is replaced by a fixed stream that the Rust unit tests replay.
import { writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import {
  createAmbleV2ClientChannel,
  createAmbleV2DaemonChannel,
} from "../../../packages/relay/src/amble-v2-channel.ts";
import { encodeRecord } from "../../../packages/relay/src/amble-v2-record.ts";
import { arrayBufferToBase64, base64ToArrayBuffer } from "../../../packages/relay/src/base64.ts";
import * as crypto from "../../../packages/relay/src/crypto.ts";
import {
  createClientChannel,
  createDaemonChannel,
  type Transport,
} from "../../../packages/relay/src/encrypted-channel.ts";

const require = createRequire(new URL("../../../packages/relay/src/crypto.ts", import.meta.url));
const nacl = require("tweetnacl");

crypto.generateKeyPair(); // lets the library finish its own PRNG setup first
let next = 0;
function resetRandom(): void {
  next = 0;
  nacl.setPRNG((out: Uint8Array, n: number) => {
    for (let i = 0; i < n; i++, next++) out[i] = (next * 151 + (next >>> 8)) & 0xff;
  });
}

const b64 = (bytes: Uint8Array | ArrayBuffer) =>
  Buffer.from(bytes as Uint8Array).toString("base64");
const bytes = (length: number, seed: number) =>
  Uint8Array.from({ length }, (_, i) => (i * 31 + seed) & 0xff);
const attempt = <T,>(run: () => T) => {
  try {
    return { ok: run() };
  } catch (error) {
    return { error: (error as Error).message };
  }
};

resetRandom();
const boxes = [0, 1, 6, 31, 32, 33, 64, 1000].map((length, index) => {
  const ours = nacl.box.keyPair.fromSecretKey(bytes(32, index + 1));
  const theirs = nacl.box.keyPair.fromSecretKey(bytes(32, index + 101));
  const shared = crypto.deriveSharedKey(ours.secretKey, theirs.publicKey);
  const plaintext = bytes(length, index);
  return {
    secretKey: b64(ours.secretKey),
    publicKey: b64(ours.publicKey),
    peerPublicKey: b64(theirs.publicKey),
    sharedKey: b64(shared),
    plaintext: b64(plaintext),
    bundle: b64(crypto.encrypt(shared, plaintext.slice().buffer)),
  };
});

const base64Inputs = [
  "",
  "AAAA",
  "AAA",
  "AA",
  "A",
  "AAAAA",
  "AAAAAA",
  "  Zm9vYmE \n",
  "-_-_",
  "+/+/",
  "Zm9v!mFy",
  "Zm 9v",
  "Zg==",
  "Zg=",
  "Zg==AAAA",
  "Zm8=Zm8=",
  "=",
  "====",
  "==AA",
  "A===",
  "AB==",
  "é€😀x",
  '{"type":"x"}',
  "\ufeffQUJD\u00a0",
  "QUJD\u0085",
];
const base64 = base64Inputs.map((input) =>
  Object.assign(
    { input },
    attempt(() => b64(base64ToArrayBuffer(input))),
    { secretKey: attempt(() => b64(crypto.importSecretKey(input))) },
  ),
);

const recordKey = crypto.deriveSharedKey(
  bytes(32, 7),
  nacl.box.keyPair.fromSecretKey(bytes(32, 8)).publicKey,
);
resetRandom();
const records = [
  { kind: 1, direction: 2, sequence: 0, payload: 32 },
  { kind: 2, direction: 1, sequence: 0, payload: 0 },
  { kind: 3, direction: 2, sequence: 0, payload: 0 },
  { kind: 4, direction: 1, sequence: 1, payload: 5 },
  { kind: 5, direction: 2, sequence: 0x1_0000_0002, payload: 3 },
  { kind: 4, direction: 1, sequence: Number.MAX_SAFE_INTEGER, payload: 1 },
].map((spec, index) => {
  const record = {
    kind: spec.kind as 1,
    direction: spec.direction as 1,
    sequence: spec.sequence,
    session: bytes(32, index),
    payload: bytes(spec.payload, index + 9),
  };
  return Object.assign(spec, {
    session: b64(record.session),
    payload: b64(record.payload),
    bundle: b64(encodeRecord(recordKey, record)),
  });
});

type Data = string | ArrayBuffer;
const encodeFrame = (from: string, data: Data) =>
  typeof data === "string" ? { from, text: data } : { from, binary: b64(data) };
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

function link() {
  const frames: ReturnType<typeof encodeFrame>[] = [];
  const make = (from: string, peer: () => Transport): Transport => ({
    onmessage: null,
    onclose: null,
    onerror: null,
    close: () => {},
    send: (data) => {
      frames.push(encodeFrame(from, data));
      setTimeout(() => peer().onmessage?.({ data, isBinary: data instanceof ArrayBuffer }), 0);
    },
  });
  const daemon: Transport = make("daemon", () => client);
  const client: Transport = make("client", () => daemon);
  return { frames, daemon, client };
}

const daemonSecret = bytes(32, 200);
const daemonPair = nacl.box.keyPair.fromSecretKey(daemonSecret);
const messages: Array<{ from: "client" | "daemon"; text?: string; binary?: string }> = [
  { from: "client", text: "hello from client \u2713 \u{1F389}" },
  { from: "daemon", text: '{"looks":"like json"}' },
  { from: "client", binary: b64(bytes(40, 3)) },
  { from: "daemon", binary: b64(new TextEncoder().encode("ASCII output")) },
  { from: "daemon", text: "" },
];

async function transcript(
  openDaemon: typeof createDaemonChannel,
  openClient: typeof createClientChannel,
) {
  resetRandom();
  const wire = link();
  const daemonPromise = openDaemon(wire.daemon, daemonPair, {});
  const client = await openClient(wire.client, b64(daemonPair.publicKey), {});
  const daemon = await daemonPromise;
  await tick();
  for (const message of messages) {
    const sender = message.from === "client" ? client : daemon;
    await sender.send(
      message.text ?? Uint8Array.from(Buffer.from(message.binary!, "base64")).buffer,
    );
    await tick();
  }
  return wire.frames;
}

const v1 = await transcript(createDaemonChannel, createClientChannel);
const v2 = await transcript(
  createAmbleV2DaemonChannel as unknown as typeof createDaemonChannel,
  createAmbleV2ClientChannel as unknown as typeof createClientChannel,
);

const helloInputs = [
  '{"type":"invalid"}',
  "not json",
  "[1]",
  "null",
  '{"type":5,"key":"k"}',
  '{"type":null}',
  '{"type":true}',
  '{"type":"e2ee_hello","key":"  "}',
  '{"type":"e2ee_hello","key":"k","capabilities":null}',
  '  a\n\t"b"  \\ c\u0001 ',
  "x".repeat(200),
  `xx${"\u{1F389}".repeat(100)}`,
  `x${"\u{1F389}".repeat(100)}`,
  '{"type":"e2ee_hello","key":"!!!!"}',
];
const invalidHellos = [];
for (const input of helloInputs) {
  const transport: Transport = {
    send() {},
    close() {},
    onmessage: null,
    onclose: null,
    onerror: null,
  };
  const pending = createDaemonChannel(transport, daemonPair);
  transport.onmessage?.({ data: input, isBinary: false });
  const error = await pending.then(
    () => "",
    (e: Error) => e.message,
  );
  invalidHellos.push({ input, error });
}

const vectors = {
  boxes,
  base64,
  recordKey: b64(recordKey),
  records,
  daemonSecretKey: arrayBufferToBase64(daemonSecret.slice().buffer),
  messages,
  v1,
  v2,
  invalidHellos,
};
writeFileSync(new URL("./vectors.json", import.meta.url), `${JSON.stringify(vectors, null, 1)}\n`);
process.exit(0);
