/**
 * Wire codec for the elevated input service pipe. The native service speaks the
 * same bytes. Everything here is bounded and checks lengths before allocating.
 *
 * Frame: u32 LE length, u8 type, payload. The length counts the type byte and
 * the payload (everything after the length field) and is at most 8192.
 *
 *   1 HELLO_DEVICE   deviceKey65 deviceEph65
 *   2 HELLO_SERVICE  serviceKey65 serviceEph65 challenge32 serviceSig64
 *   3 DEVICE_PROOF   deviceSig64
 *   4 READY          level byte 0..3, then an optional capabilities byte (bit 0: secure attention);
 *                    the second byte is sent only when a capability is granted
 *   5 REFUSED        code byte 1..5
 *   6 SEALED_INPUT   counter u64 BE, then AES-GCM ciphertext and tag
 *   7 ENROLL_PENDING serviceKey65 (service to device only; the answer to an
 *                    unknown device: its request is recorded, nothing is signed
 *                    or derived, and the connection then closes)
 *   8 FORGET         deviceKey65 (host to service: the pairing was removed, so its
 *                    grant is dropped; the connection then closes)
 */
import {
  DESKTOP_PERMISSION_CAPABILITIES,
  DESKTOP_PERMISSION_LEVELS,
  desktopCapabilityBit,
  effectiveCapabilities,
  type DesktopPermissionCapability,
  type DesktopPermissionLevel,
} from "./desktop-permission-levels.js";

export const ELEVATED_PIPE_PATH = "\\\\.\\pipe\\amble-elevated-input";
export const ELEVATED_PIPE_MAX_FRAME = 8192;

const POINT = 65;
const CHALLENGE = 32;
const SIGNATURE = 64;
const TAG = 16;
const MAX_SEALED_PLAINTEXT = 4096;
const HEADER = 5;

export const ELEVATED_FRAME_TYPE = {
  helloDevice: 1,
  helloService: 2,
  deviceProof: 3,
  ready: 4,
  refused: 5,
  sealedInput: 6,
  enrollPending: 7,
  forget: 8,
} as const;

export const ELEVATED_REFUSALS = [
  "unknown-device",
  "bad-signature",
  "not-granted",
  "malformed",
  "busy",
] as const;
export type ElevatedRefusal = (typeof ELEVATED_REFUSALS)[number];

export type ElevatedPipeFrame =
  | { type: "hello-device"; deviceKey: Uint8Array; deviceEphemeral: Uint8Array }
  | {
      type: "hello-service";
      serviceKey: Uint8Array;
      serviceEphemeral: Uint8Array;
      challenge: Uint8Array;
      serviceSignature: Uint8Array;
    }
  | { type: "device-proof"; deviceSignature: Uint8Array }
  | {
      type: "ready";
      level: DesktopPermissionLevel;
      /** Granted single actions; absent or empty means none. */
      capabilities?: readonly DesktopPermissionCapability[];
    }
  | { type: "refused"; code: ElevatedRefusal }
  | { type: "sealed-input"; counter: number; sealed: Uint8Array }
  | { type: "enroll-pending"; serviceKey: Uint8Array }
  | { type: "forget"; deviceKey: Uint8Array };

export type ElevatedPipeErrorCode = "oversize" | "empty" | "unknown-type" | "malformed";

export class ElevatedPipeError extends Error {
  constructor(readonly code: ElevatedPipeErrorCode) {
    super(`elevated pipe frame rejected: ${code}`);
    this.name = "ElevatedPipeError";
  }
}

const isType = (value: number): boolean => value >= 1 && value <= 8;

/** The payload sizes a type may have, checked before the payload is allocated. */
function payloadAllowed(type: number, length: number): boolean {
  switch (type) {
    case ELEVATED_FRAME_TYPE.helloDevice:
      return length === 2 * POINT;
    case ELEVATED_FRAME_TYPE.helloService:
      return length === 2 * POINT + CHALLENGE + SIGNATURE;
    case ELEVATED_FRAME_TYPE.deviceProof:
      return length === SIGNATURE;
    case ELEVATED_FRAME_TYPE.ready:
      return length === 1 || length === 2;
    case ELEVATED_FRAME_TYPE.refused:
      return length === 1;
    case ELEVATED_FRAME_TYPE.enrollPending:
    case ELEVATED_FRAME_TYPE.forget:
      return length === POINT;
    case ELEVATED_FRAME_TYPE.sealedInput:
      // At least one plaintext byte, as the native service requires (counter + tag + 1).
      return length >= 8 + TAG + 1 && length <= 8 + MAX_SEALED_PLAINTEXT + TAG;
    default:
      return false;
  }
}

export const elevatedLevelByte = (level: DesktopPermissionLevel): number =>
  DESKTOP_PERMISSION_LEVELS.indexOf(level);

function parse(type: number, payload: Uint8Array): ElevatedPipeFrame {
  switch (type) {
    case ELEVATED_FRAME_TYPE.helloDevice:
      return {
        type: "hello-device",
        deviceKey: payload.slice(0, POINT),
        deviceEphemeral: payload.slice(POINT, 2 * POINT),
      };
    case ELEVATED_FRAME_TYPE.helloService:
      return {
        type: "hello-service",
        serviceKey: payload.slice(0, POINT),
        serviceEphemeral: payload.slice(POINT, 2 * POINT),
        challenge: payload.slice(2 * POINT, 2 * POINT + CHALLENGE),
        serviceSignature: payload.slice(2 * POINT + CHALLENGE),
      };
    case ELEVATED_FRAME_TYPE.deviceProof:
      return { type: "device-proof", deviceSignature: payload.slice() };
    case ELEVATED_FRAME_TYPE.ready: {
      const level = DESKTOP_PERMISSION_LEVELS[payload[0]!];
      if (level === undefined) throw new ElevatedPipeError("malformed");
      if (payload.length === 1) return { type: "ready", level };
      const bits = payload[1]!;
      // Unknown bits, a zero byte (the service omits it) and capabilities on standard are malformed.
      const known = DESKTOP_PERMISSION_CAPABILITIES.reduce(
        (all, capability) => all | desktopCapabilityBit(capability),
        0,
      );
      if (bits === 0 || (bits & ~known) !== 0 || level === "standard")
        throw new ElevatedPipeError("malformed");
      return {
        type: "ready",
        level,
        capabilities: DESKTOP_PERMISSION_CAPABILITIES.filter(
          (capability) => (bits & desktopCapabilityBit(capability)) !== 0,
        ),
      };
    }
    case ELEVATED_FRAME_TYPE.refused: {
      const code = ELEVATED_REFUSALS[payload[0]! - 1];
      if (code === undefined) throw new ElevatedPipeError("malformed");
      return { type: "refused", code };
    }
    case ELEVATED_FRAME_TYPE.enrollPending:
      if (payload[0] !== 4) throw new ElevatedPipeError("malformed");
      return { type: "enroll-pending", serviceKey: payload.slice() };
    case ELEVATED_FRAME_TYPE.forget:
      return { type: "forget", deviceKey: payload.slice() };
    default: {
      const view = new DataView(payload.buffer, payload.byteOffset, payload.byteLength);
      const counter = view.getBigUint64(0);
      if (counter < 1n || counter > BigInt(Number.MAX_SAFE_INTEGER))
        throw new ElevatedPipeError("malformed");
      return { type: "sealed-input", counter: Number(counter), sealed: payload.slice(8) };
    }
  }
}

function fixed(value: Uint8Array, length: number): Uint8Array {
  if (value.length !== length) throw new ElevatedPipeError("malformed");
  return value;
}

/** Builds a frame from a raw type and payload. Only the encoder and the probe use it. */
export function encodeRawElevatedPipeFrame(type: number, payload: Uint8Array): Uint8Array {
  if (!Number.isInteger(type) || type < 0 || type > 255)
    throw new ElevatedPipeError("unknown-type");
  if (payload.length + 1 > ELEVATED_PIPE_MAX_FRAME) throw new ElevatedPipeError("oversize");
  const out = new Uint8Array(4 + 1 + payload.length);
  new DataView(out.buffer).setUint32(0, 1 + payload.length, true);
  out[4] = type;
  out.set(payload, 5);
  return out;
}

const join = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, part) => n + part.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
};

export function encodeElevatedPipeFrame(frame: ElevatedPipeFrame): Uint8Array {
  switch (frame.type) {
    case "hello-device":
      return encodeRawElevatedPipeFrame(
        ELEVATED_FRAME_TYPE.helloDevice,
        join(fixed(frame.deviceKey, POINT), fixed(frame.deviceEphemeral, POINT)),
      );
    case "hello-service":
      return encodeRawElevatedPipeFrame(
        ELEVATED_FRAME_TYPE.helloService,
        join(
          fixed(frame.serviceKey, POINT),
          fixed(frame.serviceEphemeral, POINT),
          fixed(frame.challenge, CHALLENGE),
          fixed(frame.serviceSignature, SIGNATURE),
        ),
      );
    case "device-proof":
      return encodeRawElevatedPipeFrame(
        ELEVATED_FRAME_TYPE.deviceProof,
        fixed(frame.deviceSignature, SIGNATURE),
      );
    case "ready": {
      const byte = elevatedLevelByte(frame.level);
      if (byte < 0) throw new ElevatedPipeError("malformed");
      const bits = effectiveCapabilities(frame.level, frame.capabilities ?? []).reduce(
        (all, capability) => all | desktopCapabilityBit(capability),
        0,
      );
      return encodeRawElevatedPipeFrame(
        ELEVATED_FRAME_TYPE.ready,
        bits === 0 ? Uint8Array.of(byte) : Uint8Array.of(byte, bits),
      );
    }
    case "refused": {
      const byte = ELEVATED_REFUSALS.indexOf(frame.code) + 1;
      if (byte < 1) throw new ElevatedPipeError("malformed");
      return encodeRawElevatedPipeFrame(ELEVATED_FRAME_TYPE.refused, Uint8Array.of(byte));
    }
    case "enroll-pending":
      if (frame.serviceKey[0] !== 4) throw new ElevatedPipeError("malformed");
      return encodeRawElevatedPipeFrame(
        ELEVATED_FRAME_TYPE.enrollPending,
        fixed(frame.serviceKey, POINT),
      );
    case "forget":
      return encodeRawElevatedPipeFrame(ELEVATED_FRAME_TYPE.forget, fixed(frame.deviceKey, POINT));
    case "sealed-input": {
      if (
        !Number.isSafeInteger(frame.counter) ||
        frame.counter < 1 ||
        !payloadAllowed(ELEVATED_FRAME_TYPE.sealedInput, 8 + frame.sealed.length)
      )
        throw new ElevatedPipeError("malformed");
      const counter = new Uint8Array(8);
      new DataView(counter.buffer).setBigUint64(0, BigInt(frame.counter));
      return encodeRawElevatedPipeFrame(
        ELEVATED_FRAME_TYPE.sealedInput,
        join(counter, frame.sealed),
      );
    }
  }
}

/**
 * Streaming decoder. The first violation throws an `ElevatedPipeError` and
 * poisons the decoder: the connection must then be closed, never resynchronised.
 */
export class ElevatedPipeDecoder {
  private readonly header = new Uint8Array(HEADER);
  private headerUsed = 0;
  private type = 0;
  private payload: Uint8Array | undefined;
  private payloadUsed = 0;
  private failed = false;

  /** True between frames: no partial header or payload is buffered. */
  get idle(): boolean {
    return this.headerUsed === 0 && !this.payload;
  }

  push(chunk: Uint8Array): ElevatedPipeFrame[] {
    if (this.failed) throw new ElevatedPipeError("malformed");
    const frames: ElevatedPipeFrame[] = [];
    try {
      let offset = 0;
      while (offset < chunk.length) {
        if (!this.payload) {
          const take = Math.min(HEADER - this.headerUsed, chunk.length - offset);
          this.header.set(chunk.subarray(offset, offset + take), this.headerUsed);
          this.headerUsed += take;
          offset += take;
          if (this.headerUsed < HEADER) break;
          const length = new DataView(this.header.buffer).getUint32(0, true);
          if (length > ELEVATED_PIPE_MAX_FRAME) throw new ElevatedPipeError("oversize");
          if (length < 1) throw new ElevatedPipeError("empty");
          this.type = this.header[4]!;
          if (!isType(this.type)) throw new ElevatedPipeError("unknown-type");
          if (!payloadAllowed(this.type, length - 1)) throw new ElevatedPipeError("malformed");
          this.payload = new Uint8Array(length - 1);
          this.payloadUsed = 0;
        }
        const take = Math.min(this.payload.length - this.payloadUsed, chunk.length - offset);
        this.payload.set(chunk.subarray(offset, offset + take), this.payloadUsed);
        this.payloadUsed += take;
        offset += take;
        if (this.payloadUsed < this.payload.length) break;
        const payload = this.payload;
        this.payload = undefined;
        this.headerUsed = 0;
        frames.push(parse(this.type, payload));
      }
    } catch (error) {
      this.failed = true;
      throw error instanceof ElevatedPipeError ? error : new ElevatedPipeError("malformed");
    }
    return frames;
  }
}

/** Decodes exactly one whole frame; truncated input and trailing bytes are rejected. */
export function decodeElevatedPipeFrame(bytes: Uint8Array): ElevatedPipeFrame {
  const decoder = new ElevatedPipeDecoder();
  const frames = decoder.push(bytes);
  if (frames.length !== 1 || !decoder.idle) throw new ElevatedPipeError("malformed");
  return frames[0]!;
}

/**
 * The availability probe: a HELLO_DEVICE with no keys. The service answers a
 * frame it cannot accept with REFUSED malformed, which proves it speaks this
 * protocol without a device identity.
 */
export const elevatedProbeFrame = (): Uint8Array =>
  encodeRawElevatedPipeFrame(ELEVATED_FRAME_TYPE.helloDevice, new Uint8Array(0));
