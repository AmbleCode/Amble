// TypeScript peer for tests/interop.rs: drives the built Amble relay against the
// Rust port over a 127.0.0.1 socket. Run through `cargo test -p amble-relay`.
import assert from "node:assert/strict";
import net from "node:net";

const dist = (file) => import(new URL(`../../../packages/relay/dist/${file}`, import.meta.url));
const secure = await dist("secure-channel.js");
const plain = await dist("encrypted-channel.js");
const v2 = await dist("amble-v2-channel.js");
const crypto = await dist("crypto.js");
const noise = await dist("noise/index.js");
const records = await dist("protected-records.js");

const port = Number(process.argv[2]);
const TEXT = 0;
const BINARY = 1;
const CLOSE = 2;
const CONTROL = 3;
const BEFORE_RETIREMENT = Date.parse("2026-12-01T00:00:00Z");
const RETIREMENT = Date.parse(`${secure.AMBLE_V2_RETIREMENT_DATE}T00:00:00Z`);
const PROLOGUE = new TextEncoder().encode("paseo-relay-e2ee/1");
const CHUNK = records.MAX_CHUNK_DATA_BYTES;

const realNow = Date.now;
const encoder = new TextEncoder();
const toArrayBuffer = (bytes) => new Uint8Array(bytes).buffer;
const b64 = (bytes) => Buffer.from(bytes).toString("base64");

/** Polls until `predicate` returns something truthy. */
async function until(predicate, what) {
  const deadline = realNow() + 8000;
  for (;;) {
    const value = predicate();
    if (value) return value;
    if (realNow() > deadline) throw new Error(`timed out waiting for ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
}

/** A connection to the Rust peer, presented to TypeScript as a WebSocket-like transport. */
async function connect(config) {
  const socket = net.connect(port, "127.0.0.1");
  await new Promise((resolve, reject) => socket.once("connect", resolve).once("error", reject));
  const link = {
    reports: [], // control events from Rust
    inbound: [], // wire frames from Rust
    outbound: [], // wire frames to Rust
    closes: [], // close frames from Rust
    closed: null, // the close this end observed
  };
  const write = (kind, payload) => {
    const header = Buffer.alloc(5);
    header[0] = kind;
    header.writeUInt32BE(payload.length, 1);
    socket.write(Buffer.concat([header, payload]));
  };
  let closeSent = false;
  const sendClose = (code, reason) => {
    if (closeSent) return;
    closeSent = true;
    write(CLOSE, Buffer.from(JSON.stringify({ code, reason })));
  };
  link.transport = {
    onmessage: null,
    onclose: null,
    onerror: null,
    send(data) {
      link.outbound.push(data);
      if (typeof data === "string") write(TEXT, Buffer.from(data));
      else write(BINARY, Buffer.from(data));
    },
    close(code = 1000, reason = "") {
      sendClose(code, reason);
    },
  };
  link.command = (command) => write(CONTROL, Buffer.from(JSON.stringify(command)));
  /** Puts raw bytes or text on the wire, bypassing the channel. */
  link.inject = (data) => link.transport.send(data);

  let buffer = Buffer.alloc(0);
  socket.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 5 && buffer.length >= 5 + buffer.readUInt32BE(1)) {
      const kind = buffer[0];
      const payload = buffer.subarray(5, 5 + buffer.readUInt32BE(1));
      buffer = buffer.subarray(5 + payload.length);
      if (kind === CONTROL) {
        link.reports.push(JSON.parse(payload.toString()));
      } else if (kind === CLOSE) {
        const { code, reason } = JSON.parse(payload.toString());
        link.closes.push({ code, reason });
        sendClose(code, reason);
        link.closed = { code, reason };
        link.transport.onclose?.(code, reason);
      } else {
        const data = kind === TEXT ? payload.toString() : toArrayBuffer(payload);
        link.inbound.push(data);
        link.transport.onmessage?.({ data, isBinary: kind === BINARY });
      }
    }
  });
  link.end = () => socket.destroy();
  link.report = (event) =>
    until(() => link.reports.find((r) => r.event === event), `Rust "${event}"`);
  /** The close Rust sent, which this end also observes. */
  link.closeFromRust = () => until(() => link.closes[0], "a close from Rust");
  write(CONTROL, Buffer.from(JSON.stringify(config)));
  return link;
}

// --- payloads ---

const pattern = (length) =>
  toArrayBuffer(Uint8Array.from({ length }, (_, i) => (i * 13 + 1) & 0xff));
const MESSAGES = [
  "hello",
  "héllo 🚀 \u0000 end",
  "",
  '{"type":"e2ee_hello"}',
  pattern(0),
  toArrayBuffer(encoder.encode("ascii bytes")),
  pattern(256),
  "x".repeat(CHUNK * 3 + 17),
  pattern(CHUNK * 2 + 100),
  "after the large ones",
];
// The base64-only mode infers the frame kind from UTF-8 validity.
const BASE64_ONLY_MESSAGES = ["hello", "héllo 🚀", "y".repeat(CHUNK + 5), pattern(70000), "end"];

const comparable = (data) => (typeof data === "string" ? data : [b64(data)]);

/** Sends every message; Rust echoes each one, so both directions are checked. */
async function roundTrip(channel, received, messages = MESSAGES) {
  const start = received.length;
  for (const message of messages) await channel.send(message);
  await until(() => received.length >= start + messages.length, "the echoes");
  assert.equal(received.length, start + messages.length);
  messages.forEach((message, i) => {
    assert.deepEqual(comparable(received[start + i]), comparable(message), `message ${i}`);
  });
}

function recorder() {
  const log = { received: [], errors: [], opened: false };
  log.events = {
    onopen: () => (log.opened = true),
    onmessage: (data) => log.received.push(data),
    onerror: (error) => log.errors.push(error),
  };
  return log;
}

// --- TypeScript client -> Rust daemon ---

async function rustDaemon(extra = {}) {
  const key = crypto.generateKeyPair();
  const link = await connect({ role: "daemon", secretKey: b64(key.secretKey), ...extra });
  return { link, key, publicKey: crypto.exportPublicKey(key.publicKey) };
}

async function tsSecureClient(link, publicKey, options = {}) {
  const log = recorder();
  const channel = await secure.openClientSecureChannel(link.transport, {
    daemonPublicKeyB64: publicKey,
    events: log.events,
    ...options,
  });
  return { channel, log };
}

async function tsPlainClient(link, publicKey) {
  const log = recorder();
  const channel = await plain.createClientChannel(link.transport, publicKey, log.events);
  return { channel, log };
}

/** A legacy client that predates binary ciphertext. */
async function tsBase64OnlyClient(link, publicKey) {
  const log = recorder();
  const pair = crypto.generateKeyPair();
  const shared = crypto.deriveSharedKey(pair.secretKey, crypto.importPublicKey(publicKey));
  let channel;
  // oxlint-disable-next-line unicorn/prefer-add-event-listener -- not a DOM event target
  link.transport.onmessage = () => {
    channel = new plain.EncryptedChannel(link.transport, shared, log.events);
    channel.setState("open");
    log.opened = true;
  };
  link.transport.send(
    JSON.stringify({ type: "e2ee_hello", key: crypto.exportPublicKey(pair.publicKey) }),
  );
  await until(() => channel, "ready");
  return { channel, log };
}

async function exchangeAsClient(make, mode, messages, extra, check) {
  const { link, publicKey } = await rustDaemon(extra);
  const { channel, log } = await make(link, publicKey);
  await until(() => log.opened, "open");
  assert.equal((await link.report("open")).mode, mode);
  await roundTrip(channel, log.received, messages);
  check?.(link, channel);
  assert.deepEqual(log.errors, []);
  channel.close(4000, "client done");
  assert.deepEqual(await link.report("closed"), {
    event: "closed",
    code: 4000,
    reason: "client done",
  });
  link.end();
}

/** A Noise client that offers no binary ciphertext, so records travel as base64 text. */
async function protectedBase64AsClient() {
  const { link, key } = await rustDaemon();
  const initiator = noise.createNoiseInitiator({ remoteStatic: key.publicKey, prologue: PROLOGUE });
  const msg1 = initiator.writeMessage(new Uint8Array([1, 0]));
  link.inject(
    JSON.stringify({
      type: "e2ee_hello",
      key: crypto.exportPublicKey(crypto.generateKeyPair().publicKey),
      protected: { v: 1, message: b64(msg1) },
    }),
  );
  const ready = JSON.parse(await until(() => link.inbound[0], "ready"));
  const selected = initiator.readMessage(Buffer.from(ready.protected.message, "base64"));
  assert.deepEqual([...selected], [1, 0]);
  const keys = initiator.split();
  assert.equal((await link.report("open")).mode, "protected");
  const large = "z".repeat(CHUNK + 9);
  for (const [kind, data] of [
    ["text", encoder.encode("base64 text")],
    ["binary", new Uint8Array([0, 255, 7])],
    ["text", encoder.encode(large)],
  ]) {
    const next = link.inbound.length;
    link.inject(b64(records.encodeProtectedRecord(kind, data, keys.send)));
    const echo = await until(() => link.inbound[next], "an echo");
    assert.equal(typeof echo, "string");
    const frame = records.decodeProtectedRecord(Buffer.from(echo, "base64"), keys.receive);
    assert.equal(frame.kind, kind);
    assert.equal(b64(frame.data), b64(data));
  }
  link.end();
}

/** Rust daemon refuses the TypeScript client with `code` and `reason`. */
async function daemonRefuses(extra, make, code, reason, message) {
  const { link, publicKey } = await rustDaemon(extra);
  await make(link, publicKey);
  assert.deepEqual(await link.closeFromRust(), { code, reason });
  const refused = await link.report("refused");
  assert.match(refused.message, message);
  link.end();
}

/** Opens a channel, injects a bad frame, and expects Rust's close. */
async function daemonClosesOn(make, mode, frameFor, code, reason) {
  const { link, publicKey } = await rustDaemon();
  const { channel, log } = await make(link, publicKey);
  await until(() => log.opened, "open");
  assert.equal((await link.report("open")).mode, mode);
  await roundTrip(channel, log.received, ["before"]);
  link.inject(frameFor(link));
  assert.deepEqual(await link.closeFromRust(), { code, reason });
  link.end();
}

const hello = (link) =>
  link.outbound.find((f) => typeof f === "string" && f.includes("e2ee_hello"));
const lastRecord = (link) => link.outbound.at(-1);
const garbage = () => toArrayBuffer(Buffer.alloc(64));

// --- Rust client -> TypeScript daemon ---

async function rustClient(extra = {}) {
  const key = crypto.generateKeyPair();
  const link = await connect({
    role: "client",
    daemonPublicKey: crypto.exportPublicKey(key.publicKey),
    ...extra,
  });
  return { link, key };
}

async function tsSecureDaemon(link, key, options = {}) {
  const log = recorder();
  const channel = secure.openDaemonSecureChannel(link.transport, {
    daemonKeyPair: key,
    events: log.events,
    ...options,
  });
  return { channel, log };
}

async function tsPlainDaemon(link, key) {
  const log = recorder();
  const channel = plain.createDaemonChannel(link.transport, key, log.events);
  return { channel, log };
}

async function tsV2Daemon(link, key) {
  const log = recorder();
  const channel = v2.createAmbleV2DaemonChannel(link.transport, key, log.events);
  return { channel, log };
}

/** A legacy daemon that predates binary ciphertext. */
async function tsBase64OnlyDaemon(link, key) {
  const log = recorder();
  const channel = new Promise((resolve) => {
    // oxlint-disable-next-line unicorn/prefer-add-event-listener -- not a DOM event target
    link.transport.onmessage = (message) => {
      const client = crypto.importPublicKey(JSON.parse(message.data).key);
      const shared = crypto.deriveSharedKey(key.secretKey, client);
      link.transport.send(JSON.stringify({ type: "e2ee_ready" }));
      const legacy = new plain.EncryptedChannel(link.transport, shared, log.events, {
        daemonKeyPair: key,
      });
      legacy.setState("open");
      resolve(legacy);
    };
  });
  return { channel, log };
}

/** A Noise daemon that declines binary ciphertext. */
async function protectedBase64AsDaemon() {
  const { link, key } = await rustClient();
  const clientHello = JSON.parse(await until(() => link.inbound[0], "hello"));
  const responder = noise.createNoiseResponder({ localStatic: key, prologue: PROLOGUE });
  const offered = responder.readMessage(Buffer.from(clientHello.protected.message, "base64"));
  assert.deepEqual([...offered], [1, 1]);
  const msg2 = responder.writeMessage(new Uint8Array([1, 0]));
  link.inject(JSON.stringify({ type: "e2ee_ready", protected: { v: 1, message: b64(msg2) } }));
  const keys = responder.split();
  assert.equal((await link.report("open")).mode, "protected");
  for (const [kind, data] of [
    ["text", encoder.encode("base64 text")],
    ["binary", new Uint8Array(CHUNK + 3).fill(9)],
  ]) {
    const next = link.inbound.length;
    link.inject(b64(records.encodeProtectedRecord(kind, data, keys.send)));
    const echo = await until(() => link.inbound[next], "an echo");
    assert.equal(typeof echo, "string");
    const frame = records.decodeProtectedRecord(Buffer.from(echo, "base64"), keys.receive);
    assert.equal(frame.kind, kind);
    assert.equal(b64(frame.data), b64(data));
  }
  link.end();
}

/**
 * The TypeScript daemon sends; Rust echoes. Messages Rust queued before the
 * handshake finished must arrive first and in order.
 */
async function exchangeAsDaemon(make, mode, messages, extra, check) {
  const queued = ["queued one", "queued two"];
  const { link, key } = await rustClient({ ...extra, sendOnStart: queued });
  const { channel: opening, log } = await make(link, key);
  const channel = await opening;
  assert.equal((await link.report("open")).mode, mode);
  await until(() => log.received.length === queued.length, "queued messages");
  assert.deepEqual(log.received, queued);
  await roundTrip(channel, log.received, messages);
  check?.(link, channel);
  assert.deepEqual(log.errors, []);
  channel.close(4000, "daemon done");
  assert.deepEqual(await link.report("closed"), {
    event: "closed",
    code: 4000,
    reason: "daemon done",
  });
  link.end();
}

async function daemonRejectsRustClient(make, extra, code, reason) {
  const { link, key } = await rustClient(extra);
  const { channel } = await make(link, key);
  const error = await channel.then(
    () => assert.fail("the daemon must refuse"),
    (rejected) => rejected,
  );
  assert.equal(error.closeCode, code);
  assert.equal(error.closeReason, reason);
  link.transport.close(error.closeCode, error.closeReason);
  assert.deepEqual(await link.report("closed"), { event: "closed", code, reason });
  link.end();
}

// --- cases ---

const v2Client = (link, publicKey) => tsSecureClient(link, publicKey, { peerProtocol: "amble-v2" });
const v2Extra = { peerProtocol: "amble-v2", nowMs: BEFORE_RETIREMENT };
const binaryOnly = (link) => {
  const sent = link.outbound.slice(1);
  assert.ok(
    sent.every((frame) => typeof frame !== "string"),
    "records are binary frames",
  );
  assert.ok(
    sent.some((frame) => frame.byteLength > CHUNK * 3),
    "a chunked record",
  );
  assert.ok(link.inbound.slice(1).every((frame) => typeof frame !== "string"));
};
const PROTECTED_REQUIRED = secure.PROTECTED_MODE_REQUIRED_CLOSE_REASON;

/** name -> [run, TypeScript clock] */
const cases = {
  "TS client -> Rust daemon: protected": () =>
    exchangeAsClient(tsSecureClient, "protected", MESSAGES, {}, binaryOnly),
  "TS client -> Rust daemon: protected, base64 records": protectedBase64AsClient,
  "TS client -> Rust daemon: protected minimum": () =>
    exchangeAsClient(tsSecureClient, "protected", ["hi"], { minimum: "protected" }),
  "TS client -> Rust daemon: legacy": () => exchangeAsClient(tsPlainClient, "legacy", MESSAGES, {}),
  "TS client -> Rust daemon: legacy, base64 only": () =>
    exchangeAsClient(tsBase64OnlyClient, "legacy", BASE64_ONLY_MESSAGES, {}),
  "TS client -> Rust plain daemon: legacy": () =>
    exchangeAsClient(tsPlainClient, "legacy", MESSAGES, { api: "plain" }),
  "TS client -> Rust daemon: amble-v2": () =>
    exchangeAsClient(v2Client, "legacy", MESSAGES, { nowMs: BEFORE_RETIREMENT }),

  "Rust daemon refuses legacy under a protected minimum": () =>
    daemonRefuses({ minimum: "protected" }, tsPlainClient, 1008, PROTECTED_REQUIRED, /only legacy/),
  "Rust daemon refuses amble-v2 under a protected minimum": () =>
    daemonRefuses(
      { minimum: "protected", nowMs: BEFORE_RETIREMENT },
      v2Client,
      1008,
      PROTECTED_REQUIRED,
      /previous endpoint protocol/,
    ),
  "Rust daemon refuses retired amble-v2": () =>
    daemonRefuses(
      { nowMs: RETIREMENT },
      v2Client,
      4004,
      "E2EE_UPDATE_REQUIRED",
      /E2EE_UPDATE_REQUIRED/,
    ),
  "Rust daemon fails a hello for another daemon key": () =>
    daemonRefuses(
      {},
      (link) => tsSecureClient(link, crypto.exportPublicKey(crypto.generateKeyPair().publicKey)),
      1011,
      "handshake failed",
      /authentication failed/,
    ),
  "Rust daemon fails a malformed hello": () =>
    daemonRefuses(
      {},
      (link) => link.inject("not json"),
      1011,
      "handshake failed",
      /^Invalid hello message: "not json"$/,
    ),
  "Rust daemon closes on a replayed record": () =>
    daemonClosesOn(tsSecureClient, "protected", lastRecord, 1011, "authentication failed"),
  "Rust daemon closes on a garbage record": () =>
    daemonClosesOn(tsSecureClient, "protected", garbage, 1011, "invalid chunk length"),
  "Rust daemon closes on plaintext": () =>
    daemonClosesOn(
      tsSecureClient,
      "protected",
      () => '{"type":"ping"}',
      1011,
      "Received plaintext frame on encrypted channel",
    ),
  "Rust daemon closes on a different hello": () =>
    daemonClosesOn(
      tsSecureClient,
      "protected",
      (link) => hello(link).replace('"v":1', '"v":1 '),
      1008,
      "E2EE re-handshake transcript mismatch",
    ),
  "Rust daemon closes on a garbage legacy frame": () =>
    daemonClosesOn(tsPlainClient, "legacy", garbage, 1011, "Decryption failed"),
  "Rust daemon closes on a replayed amble-v2 record": [
    () => daemonClosesOn(v2Client, "legacy", lastRecord, 4001, "E2EE_PROTOCOL_ERROR"),
  ],
  "Rust daemon close reaches the TS client": async () => {
    const { link, publicKey } = await rustDaemon();
    const { log } = await tsSecureClient(link, publicKey);
    await until(() => log.opened, "open");
    await link.report("open");
    link.command({ cmd: "close", code: 4000, reason: "daemon done" });
    assert.deepEqual(await link.closeFromRust(), { code: 4000, reason: "daemon done" });
    link.end();
  },

  "Rust client -> TS daemon: protected": () =>
    exchangeAsDaemon(tsSecureDaemon, "protected", MESSAGES, { minimum: "protected" }, binaryOnly),
  "Rust client -> TS daemon: protected, base64 records": protectedBase64AsDaemon,
  "Rust client -> TS plain daemon: legacy": () =>
    exchangeAsDaemon(tsPlainDaemon, "legacy", MESSAGES, {}),
  "Rust client -> TS daemon: legacy, base64 only": () =>
    exchangeAsDaemon(tsBase64OnlyDaemon, "legacy", BASE64_ONLY_MESSAGES, {}),
  "Rust plain client -> TS daemon: legacy": () =>
    exchangeAsDaemon(tsSecureDaemon, "legacy", MESSAGES, { api: "plain" }),
  "Rust client -> TS daemon: amble-v2": () =>
    exchangeAsDaemon(tsSecureDaemon, "legacy", MESSAGES, v2Extra),
  "Rust client -> TS v2 daemon: amble-v2": () =>
    exchangeAsDaemon(tsV2Daemon, "legacy", MESSAGES, v2Extra),

  "TS daemon refuses a legacy Rust client under a protected minimum": () =>
    daemonRejectsRustClient(
      (link, key) => tsSecureDaemon(link, key, { minimumMode: "protected" }),
      { api: "plain" },
      1008,
      PROTECTED_REQUIRED,
    ),
  "TS daemon refuses an amble-v2 Rust client under a protected minimum": () =>
    daemonRejectsRustClient(
      (link, key) => tsSecureDaemon(link, key, { minimumMode: "protected" }),
      v2Extra,
      1008,
      PROTECTED_REQUIRED,
    ),
  "TS daemon refuses a retired amble-v2 Rust client": [
    () => daemonRejectsRustClient(tsSecureDaemon, v2Extra, 4004, "E2EE_UPDATE_REQUIRED"),
    RETIREMENT,
  ],
  "Rust client refuses to speak retired amble-v2": async () => {
    const { link } = await rustClient({ peerProtocol: "amble-v2", nowMs: RETIREMENT });
    assert.deepEqual(await link.closeFromRust(), { code: 4004, reason: "E2EE_UPDATE_REQUIRED" });
    assert.equal((await link.report("refused")).policy, true);
    assert.deepEqual(link.inbound, []);
    link.end();
  },
  "Rust client with a protected minimum refuses a legacy daemon": async () => {
    const { link, key } = await rustClient({ minimum: "protected" });
    await tsPlainDaemon(link, key);
    const reason = "daemon offered only legacy endpoint security";
    assert.deepEqual(await link.closeFromRust(), { code: 4002, reason });
    assert.equal((await link.report("error")).message, reason);
    link.end();
  },
  "Rust client closes on a tampered ready": async () => {
    const { link, key } = await rustClient();
    const send = link.transport.send;
    link.transport.send = (data) => {
      const ready = JSON.parse(data);
      const msg2 = Buffer.from(ready.protected.message, "base64");
      msg2[msg2.length - 1] ^= 1;
      ready.protected.message = b64(msg2);
      send(JSON.stringify(ready));
    };
    await tsSecureDaemon(link, key);
    assert.deepEqual(await link.closeFromRust(), { code: 4002, reason: "authentication failed" });
    link.end();
  },
  "Rust client closes on a garbage record": async () => {
    const { link, key } = await rustClient();
    const { channel } = await tsSecureDaemon(link, key);
    await channel;
    await link.report("open");
    link.inject(garbage());
    assert.deepEqual(await link.closeFromRust(), { code: 4003, reason: "invalid chunk length" });
    link.end();
  },
  "Rust client close reaches the TS daemon": async () => {
    const { link, key } = await rustClient();
    const closes = [];
    const channel = await secure.openDaemonSecureChannel(link.transport, {
      daemonKeyPair: key,
      events: { onclose: (code, reason) => closes.push([code, reason]) },
    });
    await link.report("open");
    link.command({ cmd: "close", code: 4000, reason: "client done" });
    await until(() => closes.length, "close");
    assert.deepEqual(closes, [[4000, "client done"]]);
    assert.equal(channel.isOpen(), false);
    link.end();
  },
};

let passed = 0;
for (const [name, entry] of Object.entries(cases)) {
  const [run, now = BEFORE_RETIREMENT] = [entry].flat();
  Date.now = () => now;
  try {
    await run();
    passed += 1;
  } catch (error) {
    console.error(`FAILED: ${name}\n${error.stack ?? error}`);
    process.exit(1);
  } finally {
    Date.now = realNow;
  }
}
console.log(`${passed} cases passed`);
process.exit(0);
