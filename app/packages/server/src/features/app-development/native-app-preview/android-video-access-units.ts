import { performance } from "node:perf_hooks";
import type { AndroidVideoPacket } from "./android-video.js";

function invalid(): never {
  throw new Error("NATIVE_FRAME_INVALID");
}
class Bits {
  private offset = 0;
  constructor(private readonly bytes: Uint8Array) {}
  read(count: number): number {
    if (count > 32 || this.offset + count > this.bytes.length * 8) invalid();
    let value = 0;
    for (let n = 0; n < count; n++, this.offset++)
      value = value * 2 + ((this.bytes[this.offset >> 3]! >> (7 - (this.offset & 7))) & 1);
    return value;
  }
  ue(): number {
    let zeroes = 0;
    while (this.read(1) === 0) if (++zeroes > 30) invalid();
    return 2 ** zeroes - 1 + this.read(zeroes);
  }
  se(): number {
    const value = this.ue();
    return value & 1 ? (value + 1) / 2 : -value / 2;
  }
}
function payload(packet: AndroidVideoPacket): Uint8Array {
  const bytes = packet.bytes;
  if (bytes.length > 4 * 1024 * 1024) throw new Error("NATIVE_FRAME_TOO_LARGE");
  const prefix =
    bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 1
      ? 3
      : bytes[0] === 0 && bytes[1] === 0 && bytes[2] === 0 && bytes[3] === 1
        ? 4
        : invalid();
  if (bytes.length <= prefix || bytes[prefix]! & 0x80 || (bytes[prefix]! & 31) !== packet.nalType)
    invalid();
  const result: number[] = [];
  for (let i = prefix + 1; i < bytes.length; i++) {
    if (bytes[i] === 3 && bytes[i - 1] === 0 && bytes[i - 2] === 0) {
      if (i + 1 === bytes.length || bytes[i + 1]! > 3) invalid();
      continue;
    }
    result.push(bytes[i]!);
  }
  return new Uint8Array(result);
}
interface Sps {
  id: number;
  frameBits: number;
  pocBits: number;
  width: number;
  height: number;
  codec: string;
}
function sps(packet: AndroidVideoPacket): Sps {
  if (packet.bytes.length > 64 * 1024) invalid();
  const bytes = payload(packet);
  const bits = new Bits(bytes);
  const profile = bits.read(8),
    constraints = bits.read(8),
    level = bits.read(8),
    id = bits.ue();
  if (![66, 77, 100].includes(profile) || id > 31 || constraints & 3) invalid();
  if (profile === 100) {
    if (bits.ue() !== 1 || bits.ue() !== 0 || bits.ue() !== 0) invalid();
    bits.read(1);
    if (bits.read(1)) invalid(); // Custom scaling matrices require a separate supported profile.
  }
  const frameBits = bits.ue() + 4;
  if (frameBits > 16) invalid();
  const pocType = bits.ue();
  const pocBits = pocType === 0 ? bits.ue() + 4 : pocType === 2 ? 0 : invalid();
  if (pocBits > 16) invalid();
  bits.ue();
  bits.read(1);
  const widthMbs = bits.ue() + 1,
    heightMbs = bits.ue() + 1;
  if (!bits.read(1)) invalid(); // No field/interlaced pictures.
  bits.read(1);
  let left = 0,
    right = 0,
    top = 0,
    bottom = 0;
  if (bits.read(1)) {
    left = bits.ue();
    right = bits.ue();
    top = bits.ue();
    bottom = bits.ue();
  }
  const width = widthMbs * 16 - 2 * (left + right),
    height = heightMbs * 16 - 2 * (top + bottom);
  if (width < 1 || height < 1 || width > 7680 || height > 4320) invalid();
  return {
    id,
    frameBits,
    pocBits,
    width,
    height,
    codec: `avc1.${[profile, constraints, level].map((n) => n.toString(16).padStart(2, "0")).join("")}`,
  };
}
interface Pps {
  id: number;
  spsId: number;
  bottomPoc: boolean;
}
function pps(packet: AndroidVideoPacket): Pps {
  if (packet.bytes.length > 64 * 1024) invalid();
  const bits = new Bits(payload(packet));
  const id = bits.ue(),
    spsId = bits.ue();
  if (id > 255 || spsId > 31) invalid();
  bits.read(1);
  const bottomPoc = !!bits.read(1);
  if (bits.ue() !== 0) invalid(); // Slice groups/FMO are unsupported.
  bits.ue();
  bits.ue();
  bits.read(1);
  bits.read(2);
  bits.se();
  bits.se();
  bits.se();
  bits.read(1);
  bits.read(1);
  if (bits.read(1)) invalid(); // Redundant coded pictures are unsupported.
  return { id, spsId, bottomPoc };
}

export interface AndroidVideoAccessUnit {
  readonly codec: string;
  readonly format: "annex-b";
  readonly width: number;
  readonly height: number;
  readonly bytes: Uint8Array;
  readonly keyframe: boolean;
  readonly sequence: number;
  /** Monotonic microseconds at host assembly, not a guest capture timestamp. */
  readonly timestampUs: number;
  readonly timestampOrigin: "host-arrival";
  readonly discontinuity: boolean;
  readonly configurationGeneration: number;
}

/** Fail-closed progressive 8-bit 4:2:0 screenrecord profile. A changed resolution
 * rejects the source instead of cropping a rotated or substituted emulator.
 * Retains one picture until the next picture boundary; emits no B/field/FMO stream.
 */
export function createAndroidVideoAccessUnitAssembler(input: {
  width: number;
  height: number;
  nowMicros?: () => number;
}) {
  if (
    !Number.isSafeInteger(input.width) ||
    !Number.isSafeInteger(input.height) ||
    input.width < 1 ||
    input.height < 1 ||
    input.width > 7680 ||
    input.height > 4320
  )
    invalid();
  const now = input.nowMicros ?? (() => performance.now() * 1000);
  const expectedWidth = input.width,
    expectedHeight = input.height;
  let activeSps: Sps | undefined, activePps: Pps | undefined;
  let spsBytes: Uint8Array | undefined, ppsBytes: Uint8Array | undefined;
  let nals: Uint8Array[] = [],
    byteCount = 0,
    picture: string | undefined;
  let keyframe = false,
    admitted = false,
    discontinuity = true;
  let generation = 1,
    sequence = 0,
    lastTimestamp = -1,
    lastPacket = -1;
  const clearPicture = () => {
    nals = [];
    byteCount = 0;
    picture = undefined;
    keyframe = false;
  };
  const reset = () => {
    clearPicture();
    admitted = false;
    discontinuity = true;
  };
  const append = (bytes: Uint8Array) => {
    if (byteCount + bytes.length > 4 * 1024 * 1024 || nals.length >= 256)
      throw new Error("NATIVE_FRAME_TOO_LARGE");
    nals.push(new Uint8Array(bytes));
    byteCount += bytes.length;
  };
  const flush = (): AndroidVideoAccessUnit[] => {
    if (!picture || !admitted || !activeSps) {
      clearPicture();
      return [];
    }
    const timestamp = Math.floor(now());
    if (!Number.isSafeInteger(timestamp) || timestamp < 0) invalid();
    const unit: AndroidVideoAccessUnit = {
      codec: activeSps.codec,
      format: "annex-b",
      width: activeSps.width,
      height: activeSps.height,
      bytes: Buffer.concat(nals),
      keyframe,
      sequence: sequence++,
      timestampUs: Math.max(lastTimestamp + 1, timestamp),
      timestampOrigin: "host-arrival",
      discontinuity,
      configurationGeneration: generation,
    };
    lastTimestamp = unit.timestampUs;
    discontinuity = false;
    clearPicture();
    return [unit];
  };
  return {
    push(packet: AndroidVideoPacket): AndroidVideoAccessUnit[] {
      if (!Number.isSafeInteger(packet.sequence) || packet.sequence <= lastPacket) invalid();
      if (packet.sequence !== lastPacket + 1) reset();
      lastPacket = packet.sequence;
      payload(packet);
      if (packet.nalType === 7 || packet.nalType === 8) {
        const output = flush();
        const old = packet.nalType === 7 ? spsBytes : ppsBytes;
        if (old && !Buffer.from(old).equals(packet.bytes)) {
          reset();
          generation++;
        }
        if (packet.nalType === 7) {
          activeSps = sps(packet);
          if (activeSps.width !== expectedWidth || activeSps.height !== expectedHeight) invalid();
          spsBytes = new Uint8Array(packet.bytes);
        } else {
          activePps = pps(packet);
          ppsBytes = new Uint8Array(packet.bytes);
        }
        return output;
      }
      if (packet.nalType === 9) return flush();
      if (packet.nalType === 10 || packet.nalType === 11) {
        const output = flush();
        reset();
        return output;
      }
      if (packet.nalType === 6 || packet.nalType === 12) return []; // Optional SEI/filler is not required for decoding.
      if (
        ![1, 5].includes(packet.nalType) ||
        !activeSps ||
        !activePps ||
        activePps.spsId !== activeSps.id ||
        !spsBytes ||
        !ppsBytes
      )
        invalid();
      const bits = new Bits(payload(packet));
      const firstMb = bits.ue(),
        sliceType = bits.ue();
      if (sliceType > 9 || ![0, 2].includes(sliceType % 5) || bits.ue() !== activePps.id) invalid();
      const frame = bits.read(activeSps.frameBits);
      const idr = packet.nalType === 5;
      if (idr && (frame !== 0 || sliceType % 5 !== 2)) invalid();
      const idrId = idr ? bits.ue() : -1;
      const poc = activeSps.pocBits ? bits.read(activeSps.pocBits) : 0;
      const bottom = activeSps.pocBits && activePps.bottomPoc ? bits.se() : 0;
      const prefix = packet.bytes[2] === 1 ? 3 : 4;
      const reference = (packet.bytes[prefix]! & 0x60) !== 0;
      const identity = `${frame}:${idr}:${idrId}:${poc}:${bottom}:${reference}`;
      if (!idr && !admitted) return [];
      let output: AndroidVideoAccessUnit[] = [];
      if (picture && (firstMb === 0 || picture !== identity)) output = flush();
      if (!picture) {
        if (firstMb !== 0) {
          reset();
          return output;
        }
        if (idr) {
          admitted = true;
          append(spsBytes);
          append(ppsBytes);
        }
        picture = identity;
        keyframe = idr;
      }
      append(packet.bytes);
      return output;
    },
    /** Caller must re-admit a fresh source after a rotation or stream restart. */
    reset,
  };
}
