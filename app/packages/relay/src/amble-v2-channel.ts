// Amble relay endpoint protocol v2, kept so previous-release Amble peers still connect (ADR-0123).
/// <reference lib="dom" />
import {
  e2eeDiagnosticReason,
  withE2eeDiagnostic,
  type E2eeDiagnosticReason,
} from "./e2ee-diagnostics.js";
import {
  generateKeyPair,
  exportPublicKey,
  importPublicKey,
  deriveSharedKey,
  randomSessionBytes,
  type KeyPair,
  type SharedKey,
} from "./crypto.js";
import { arrayBufferToBase64, base64ToArrayBuffer } from "./base64.js";
import {
  decodeRecord,
  encodeRecord,
  equalBytes,
  E2EE_VERSION,
  E2EE_UPDATE_REQUIRED,
  E2EE_PROTOCOL_ERROR,
  E2EE_HANDSHAKE_TIMEOUT,
  RECORD_HEADER_BYTES,
  type Direction,
  type RecordKind,
} from "./amble-v2-record.js";
export {
  E2EE_VERSION,
  E2EE_UPDATE_REQUIRED,
  E2EE_PROTOCOL_ERROR,
  E2EE_HANDSHAKE_TIMEOUT,
} from "./amble-v2-record.js";
import type { EncryptedChannelEvents, Transport, TransportMessage } from "./encrypted-channel.js";
export type { EncryptedChannelEvents, Transport, TransportMessage };
// Match the existing relay/diff wire ceiling; preview adapters impose their smaller limits.
const MAX_FRAME_BYTES = 32 * 1024 * 1024;
const MAX_QUEUE_BYTES = 2 * MAX_FRAME_BYTES;
const OVERHEAD = 40 + RECORD_HEADER_BYTES;
const CLOSED_CODE = 4001;
export function ambleV2Base64WireByteLength(bytes: number): number {
  return 4 * Math.ceil((bytes + OVERHEAD) / 3);
}
export function ambleV2MaxPlaintextByteLength(bytes: number): number {
  return Math.floor(bytes / 4) * 3 - OVERHEAD;
}
function byteLength(data: string | ArrayBuffer): number {
  return typeof data === "string" ? new TextEncoder().encode(data).byteLength : data.byteLength;
}
function safeCode(error: unknown): string {
  return error instanceof Error &&
    [E2EE_UPDATE_REQUIRED, E2EE_HANDSHAKE_TIMEOUT].includes(error.message)
    ? error.message
    : E2EE_PROTOCOL_ERROR;
}
function parsePlain(message: TransportMessage): Record<string, unknown> | null {
  if (message.isBinary || typeof message.data !== "string" || !message.data.startsWith("{"))
    return null;
  if (message.data.length > 1024) throw new Error(E2EE_PROTOCOL_ERROR);
  const value: unknown = JSON.parse(message.data);
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error(E2EE_PROTOCOL_ERROR);
  return value as Record<string, unknown>;
}
function parseNonce(value: unknown): Uint8Array {
  if (typeof value !== "string" || value.length !== 44) throw new Error(E2EE_PROTOCOL_ERROR);
  const bytes = new Uint8Array(base64ToArrayBuffer(value));
  if (bytes.length !== 32 || arrayBufferToBase64(bytes.buffer) !== value)
    throw new Error(E2EE_PROTOCOL_ERROR);
  return bytes;
}
interface ChannelOptions {
  role: Direction;
  nonce: Uint8Array;
  session?: Uint8Array;
  hello: string;
}

/** Mandatory v2: no application dispatch before fresh mutual confirmation. */
export class AmbleV2Channel {
  /** Local-only failure context for adapters; does not affect wire closure. */
  diagnosticReason: E2eeDiagnosticReason | undefined;
  private state: "handshaking" | "open" | "closed" = "handshaking";
  private session?: Uint8Array;
  private receiveSequence = 1;
  private sendSequence = 1;
  private inbound = Promise.resolve();
  private outbound = Promise.resolve();
  private queuedBytes = 0;
  private queuedFrames = 0;
  private outboundBytes = 0;
  private outboundFrames = 0;
  private pending: Array<string | ArrayBuffer> = [];
  private pendingBytes = 0;
  private openCallbacks: Array<() => void> = [];
  private closeCallbacks: Array<() => void> = [];
  private deadline: ReturnType<typeof setTimeout>;
  private retry?: ReturnType<typeof setInterval>;
  constructor(
    private transport: Transport,
    private key: SharedKey,
    private events: EncryptedChannelEvents,
    private options: ChannelOptions,
  ) {
    this.session = options.session;
    this.deadline = setTimeout(() => this.fail(E2EE_HANDSHAKE_TIMEOUT), 10000);
    (this.deadline as unknown as { unref?: () => void }).unref?.();
    Object.assign(transport, {
      onmessage: (message: TransportMessage) => this.enqueue(message),
      onclose: (code: number, reason: string) => this.finish(code, reason),
      onerror: () => this.fail(E2EE_PROTOCOL_ERROR, "transport_failure"),
    });
  }
  start(): void {
    if (this.options.role === 2) {
      void this.handshake(1, this.options.nonce).catch(() => this.fail(E2EE_PROTOCOL_ERROR));
      return;
    }
    const hello = () => {
      if (this.state !== "handshaking" || this.session) return;
      try {
        void Promise.resolve(this.transport.send(this.options.hello)).catch(() =>
          this.fail(E2EE_PROTOCOL_ERROR),
        );
      } catch {
        this.fail(E2EE_PROTOCOL_ERROR);
      }
    };
    hello();
    this.retry = setInterval(hello, 1000);
    (this.retry as unknown as { unref?: () => void }).unref?.();
  }
  private enqueue(message: TransportMessage): Promise<void> {
    if (this.state === "closed") return Promise.resolve();
    const size =
      typeof message.data === "string" ? message.data.length * 2 : message.data.byteLength;
    if (
      size > MAX_QUEUE_BYTES ||
      this.queuedBytes + size > MAX_QUEUE_BYTES ||
      this.queuedFrames >= 200
    ) {
      this.fail(E2EE_PROTOCOL_ERROR);
      return Promise.resolve();
    }
    this.queuedBytes += size;
    this.queuedFrames++;
    const next = this.inbound
      .then(() => this.receive(message))
      .catch((error: unknown) => this.fail(safeCode(error), e2eeDiagnosticReason(error)))
      .finally(() => {
        this.queuedBytes -= size;
        this.queuedFrames--;
      });
    this.inbound = next;
    return next;
  }
  private async receive(message: TransportMessage): Promise<void> {
    if (this.state === "closed") return;
    let plain: Record<string, unknown> | null;
    try {
      plain = parsePlain(message);
    } catch (error) {
      throw withE2eeDiagnostic(error, "malformed_frame");
    }
    if (plain) {
      await this.receivePlain(plain);
      return;
    }
    const bytes =
      typeof message.data === "string" ? base64ToArrayBuffer(message.data) : message.data;
    if (bytes.byteLength > MAX_FRAME_BYTES) throw new Error(E2EE_PROTOCOL_ERROR);
    const record = decodeRecord(this.key, bytes);
    if (record.direction === this.options.role) throw new Error(E2EE_PROTOCOL_ERROR);
    if (this.state === "handshaking" || record.kind <= 3) {
      await this.receiveHandshake(record);
      return;
    }
    if (
      !this.session ||
      !equalBytes(record.session, this.session) ||
      record.sequence !== this.receiveSequence ||
      (record.kind !== 4 && record.kind !== 5)
    )
      throw new Error(E2EE_PROTOCOL_ERROR);
    this.receiveSequence++;
    const data =
      record.kind === 4
        ? new TextDecoder("utf-8", { fatal: true }).decode(record.payload)
        : (record.payload.buffer as ArrayBuffer);
    this.events.onmessage?.(data);
  }
  private async receivePlain(plain: Record<string, unknown>): Promise<void> {
    if (this.state === "handshaking" && plain.type === "e2ee_ready")
      throw new Error(E2EE_UPDATE_REQUIRED);
    if (
      this.state === "handshaking" &&
      plain.type === "e2ee_error" &&
      plain.code === E2EE_UPDATE_REQUIRED &&
      plain.version === E2EE_VERSION &&
      Object.keys(plain).length === 3
    )
      throw new Error(E2EE_UPDATE_REQUIRED);
    if (
      this.options.role === 2 &&
      plain.type === "e2ee_hello" &&
      JSON.stringify(plain) === this.options.hello
    ) {
      if (this.state === "handshaking") await this.handshake(1, this.options.nonce);
      return;
    }
    throw new Error(E2EE_PROTOCOL_ERROR);
  }
  private async receiveHandshake(record: ReturnType<typeof decodeRecord>): Promise<void> {
    if (record.sequence !== 0)
      throw withE2eeDiagnostic(new Error(E2EE_PROTOCOL_ERROR), "handshake_mismatch");
    if (this.options.role === 1 && record.kind === 1) {
      if (
        !equalBytes(record.payload, this.options.nonce) ||
        (this.session && !equalBytes(this.session, record.session))
      )
        throw withE2eeDiagnostic(new Error(E2EE_PROTOCOL_ERROR), "handshake_mismatch");
      this.session = record.session;
      await this.handshake(2);
      return;
    }
    if (!this.session || !equalBytes(record.session, this.session) || record.payload.length !== 0)
      throw withE2eeDiagnostic(new Error(E2EE_PROTOCOL_ERROR), "handshake_mismatch");
    if (this.options.role === 2 && record.kind === 2) {
      await this.handshake(3);
      this.open();
    } else if (this.options.role === 1 && record.kind === 3) this.open();
    else throw withE2eeDiagnostic(new Error(E2EE_PROTOCOL_ERROR), "handshake_mismatch");
  }
  private handshake(kind: RecordKind, payload: Uint8Array = new Uint8Array()): Promise<void> {
    if (!this.session) return Promise.reject(new Error(E2EE_PROTOCOL_ERROR));
    const ciphertext = encodeRecord(this.key, {
      kind,
      direction: this.options.role,
      sequence: 0,
      session: this.session,
      payload,
    });
    return this.write(arrayBufferToBase64(ciphertext));
  }
  private write(data: string | ArrayBuffer): Promise<void> {
    const bytes = byteLength(data);
    if (this.outboundBytes + bytes > MAX_QUEUE_BYTES || this.outboundFrames >= 200) {
      this.fail(E2EE_PROTOCOL_ERROR);
      return Promise.reject(new Error(E2EE_PROTOCOL_ERROR));
    }
    this.outboundBytes += bytes;
    this.outboundFrames++;
    const next = this.outbound.then(async () => {
      if (this.state === "closed") throw new Error(E2EE_PROTOCOL_ERROR);
      await this.transport.send(data);
      return undefined;
    });
    this.outbound = next
      .catch(() => this.fail(E2EE_PROTOCOL_ERROR, "transport_failure"))
      .finally(() => {
        this.outboundBytes -= bytes;
        this.outboundFrames--;
      });
    return next;
  }
  private open(): void {
    if (this.state !== "handshaking") return;
    this.state = "open";
    clearTimeout(this.deadline);
    clearInterval(this.retry);
    const pending = this.pending;
    this.pending = [];
    this.pendingBytes = 0;
    for (const data of pending) void this.send(data).catch(() => this.fail(E2EE_PROTOCOL_ERROR));
    this.events.onopen?.();
    for (const callback of this.openCallbacks) callback();
  }
  async send(data: string | ArrayBuffer): Promise<void> {
    if (
      (typeof data === "string" ? data.length : data.byteLength) > MAX_FRAME_BYTES ||
      this.outboundWireByteLength(data) > MAX_FRAME_BYTES
    )
      throw new Error(E2EE_PROTOCOL_ERROR);
    if (this.state === "handshaking") {
      const bytes = byteLength(data);
      if (this.pending.length >= 200 || this.pendingBytes + bytes > MAX_QUEUE_BYTES) {
        this.fail(E2EE_PROTOCOL_ERROR);
        throw new Error(E2EE_PROTOCOL_ERROR);
      }
      this.pending.push(typeof data === "string" ? data : data.slice(0));
      this.pendingBytes += bytes;
      return;
    }
    if (this.state !== "open" || !this.session || !Number.isSafeInteger(this.sendSequence))
      throw new Error(E2EE_PROTOCOL_ERROR);
    const payload =
      typeof data === "string" ? new TextEncoder().encode(data) : new Uint8Array(data);
    const ciphertext = encodeRecord(this.key, {
      kind: typeof data === "string" ? 4 : 5,
      direction: this.options.role,
      sequence: this.sendSequence++,
      session: this.session,
      payload,
    });
    await this.write(typeof data === "string" ? arrayBufferToBase64(ciphertext) : ciphertext);
  }
  outboundWireByteLength(data: string | ArrayBuffer): number {
    return typeof data === "string"
      ? ambleV2Base64WireByteLength(byteLength(data))
      : data.byteLength + OVERHEAD;
  }
  private fail(
    code: string,
    reason: E2eeDiagnosticReason = e2eeDiagnosticReason(new Error(code)),
  ): void {
    if (this.state === "closed") return;
    this.diagnosticReason = reason;
    const closeCode = code === E2EE_UPDATE_REQUIRED ? 4004 : CLOSED_CODE;
    this.finish(closeCode, code);
    this.events.onerror?.(withE2eeDiagnostic(new Error(code), reason));
    try {
      this.transport.close(closeCode, code);
    } catch {
      /* already closed */
    }
  }
  private finish(code: number, reason: string): void {
    if (this.state === "closed") return;
    this.state = "closed";
    clearTimeout(this.deadline);
    clearInterval(this.retry);
    this.pending = [];
    this.pendingBytes = 0;
    this.events.onclose?.(code, reason);
    for (const callback of this.closeCallbacks) callback();
  }
  close(code = 1000, reason = "Normal closure"): void {
    this.finish(code, reason);
    this.transport.close(code, reason);
  }
  isOpen(): boolean {
    return this.state === "open";
  }
  onTransitionToOpen(callback: () => void): void {
    this.openCallbacks.push(callback);
  }
  onClose(callback: () => void): void {
    this.closeCallbacks.push(callback);
  }
}
export async function createAmbleV2ClientChannel(
  transport: Transport,
  daemonPublicKeyB64: string,
  events: EncryptedChannelEvents = {},
): Promise<AmbleV2Channel> {
  const pair = generateKeyPair();
  const nonce = randomSessionBytes();
  const hello = JSON.stringify({
    type: "e2ee_hello",
    version: E2EE_VERSION,
    key: exportPublicKey(pair.publicKey),
    nonce: arrayBufferToBase64(nonce.buffer as ArrayBuffer),
  });
  const channel = new AmbleV2Channel(
    transport,
    deriveSharedKey(pair.secretKey, importPublicKey(daemonPublicKeyB64)),
    events,
    { role: 1, nonce, hello },
  );
  channel.start();
  return channel;
}
export async function createAmbleV2DaemonChannel(
  transport: Transport,
  pair: KeyPair,
  events: EncryptedChannelEvents = {},
): Promise<AmbleV2Channel> {
  return new Promise((resolve, reject) => {
    let done = false;
    let rejectingLegacy = false;
    const deadline = setTimeout(() => fail(E2EE_HANDSHAKE_TIMEOUT), 10000);
    (deadline as unknown as { unref?: () => void }).unref?.();
    function fail(
      code: string,
      reason: E2eeDiagnosticReason = e2eeDiagnosticReason(new Error(code)),
    ) {
      if (done) return;
      done = true;
      clearTimeout(deadline);
      reject(withE2eeDiagnostic(new Error(code), reason));
      try {
        transport.close(code === E2EE_UPDATE_REQUIRED ? 4004 : CLOSED_CODE, code);
      } catch {
        /* already closed */
      }
    }
    const onmessage = (message: TransportMessage) => {
      if (done || rejectingLegacy) return;
      try {
        const hello = parsePlain(message);
        if (hello?.type === "e2ee_hello" && hello.version !== E2EE_VERSION) {
          rejectingLegacy = true;
          void Promise.resolve(
            transport.send(
              JSON.stringify({
                type: "e2ee_error",
                code: E2EE_UPDATE_REQUIRED,
                version: E2EE_VERSION,
              }),
            ),
          )
            .catch(() => {})
            .finally(() => {
              fail(E2EE_UPDATE_REQUIRED);
            });
          return;
        }
        if (
          !hello ||
          hello.type !== "e2ee_hello" ||
          typeof hello.key !== "string" ||
          Object.keys(hello).length !== 4
        )
          throw new Error(E2EE_PROTOCOL_ERROR);
        const nonce = parseNonce(hello.nonce);
        const key = deriveSharedKey(pair.secretKey, importPublicKey(hello.key));
        done = true;
        clearTimeout(deadline);
        const channel = new AmbleV2Channel(
          transport,
          key,
          {
            ...events,
            onopen: () => {
              resolve(channel);
              events.onopen?.();
            },
            onclose: (code, reason) => {
              reject(
                withE2eeDiagnostic(
                  new Error(reason),
                  channel.diagnosticReason ?? "closed_during_handshake",
                ),
              );
              events.onclose?.(code, reason);
            },
          },
          { role: 2, nonce, session: randomSessionBytes(), hello: JSON.stringify(hello) },
        );
        channel.start();
      } catch (error) {
        fail(
          safeCode(error),
          e2eeDiagnosticReason(error) === "protocol_error"
            ? "malformed_frame"
            : e2eeDiagnosticReason(error),
        );
      }
    };
    Object.assign(transport, {
      onmessage,
      onclose: () => fail(E2EE_PROTOCOL_ERROR, "closed_during_handshake"),
      onerror: () => fail(E2EE_PROTOCOL_ERROR, "transport_failure"),
    });
  });
}
