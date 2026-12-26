import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import { normalizeStreamText } from "@getpaseo/protocol/remote-desktop";
import { windowsPhysicalKey } from "../input-windows.js";

export const SECURE_DESKTOP_PIPE = "\\\\.\\pipe\\AmbleCode.OwnerDesktop.v1";
export const MAX_FRAME_BYTES = 3840 * 2160 * 4;
export interface SecureDesktopPacket {
  secure: boolean;
  sequence: number;
  width: number;
  height: number;
  rgba?: Buffer;
}
export interface SecureDesktopSelection {
  sessionId: string;
  control: boolean;
  screenBounds: { x: number; y: number; width: number; height: number };
  maxFrameRate?: number;
  maxWidth?: number;
  maxHeight?: number;
}

export function secureDesktopHello(selection: SecureDesktopSelection): Buffer {
  const { x, y, width, height } = selection.screenBounds;
  if (
    ![x, y, width, height].every(Number.isSafeInteger) ||
    Math.abs(x) > 32768 ||
    Math.abs(y) > 32768 ||
    width < 320 ||
    width > 7680 ||
    height < 200 ||
    height > 4320
  )
    throw new Error("STREAM_UNAVAILABLE");
  const buffer = Buffer.alloc(40);
  buffer.write("LWI1");
  buffer.writeInt32LE(x, 4);
  buffer.writeInt32LE(y, 8);
  buffer.writeUInt32LE(width, 12);
  buffer.writeUInt32LE(height, 16);
  buffer.writeUInt32LE(selection.control ? 1 : 0, 20);
  buffer.writeUInt32LE(Math.max(15, Math.min(selection.maxFrameRate ?? 30, 60)), 24);
  buffer.writeUInt32LE(Math.max(320, Math.min(selection.maxWidth ?? 3840, 3840)), 28);
  buffer.writeUInt32LE(Math.max(200, Math.min(selection.maxHeight ?? 2160, 2160)), 32);
  return buffer;
}

/** Bounded streaming decoder; no buffering of arbitrary lengths or frame logs. */
export class SecureDesktopDecoder {
  private header = Buffer.alloc(24);
  private headerUsed = 0;
  private pixels: Buffer | undefined;
  private pixelsUsed = 0;
  private packet: SecureDesktopPacket | undefined;
  private failed = false;
  constructor(private readonly receive: (packet: SecureDesktopPacket) => void) {}

  push(chunk: Buffer): void {
    if (this.failed) throw new Error("STREAM_UNAVAILABLE");
    try {
      let offset = 0;
      while (offset < chunk.length) {
        if (!this.packet) {
          const count = Math.min(24 - this.headerUsed, chunk.length - offset);
          chunk.copy(this.header, this.headerUsed, offset, offset + count);
          this.headerUsed += count;
          offset += count;
          if (this.headerUsed < 24) continue;
          const size = this.header.readUInt32LE(4);
          const width = this.header.readUInt32LE(8);
          const height = this.header.readUInt32LE(12);
          const flags = this.header.readUInt32LE(20);
          if (
            this.header.toString("ascii", 0, 4) !== "LWF1" ||
            ![0, 1, 3].includes(flags) ||
            size > MAX_FRAME_BYTES ||
            (flags === 3
              ? width < 320 ||
                width > 3840 ||
                height < 200 ||
                height > 2160 ||
                size !== width * height * 4
              : size !== 0 || width !== 0 || height !== 0)
          )
            throw new Error("STREAM_UNAVAILABLE");
          this.packet = {
            secure: (flags & 1) === 1,
            width,
            height,
            sequence: this.header.readUInt32LE(16),
          };
          this.pixels = size ? Buffer.allocUnsafe(size) : undefined;
        }
        if (this.pixels) {
          const count = Math.min(this.pixels.length - this.pixelsUsed, chunk.length - offset);
          chunk.copy(this.pixels, this.pixelsUsed, offset, offset + count);
          offset += count;
          this.pixelsUsed += count;
          if (this.pixelsUsed < this.pixels.length) continue;
          this.packet.rgba = this.pixels;
        }
        const packet = this.packet;
        this.packet = undefined;
        this.pixels = undefined;
        this.pixelsUsed = 0;
        this.headerUsed = 0;
        this.receive(packet);
      }
    } catch {
      this.failed = true;
      throw new Error("STREAM_UNAVAILABLE");
    }
  }
}

function command(kind: number, a: number, b: number, flags: number, sequence: number): Buffer {
  const bytes = Buffer.alloc(24);
  bytes.write("LWC1");
  bytes.writeUInt32LE(kind, 4);
  bytes.writeInt32LE(a, 8);
  bytes.writeInt32LE(b, 12);
  bytes.writeUInt32LE(flags, 16);
  bytes.writeUInt32LE(sequence, 20);
  return bytes;
}

const NAMED_KEYS: Record<string, number> = {
  Enter: 13,
  Tab: 9,
  Escape: 27,
  Backspace: 8,
  Delete: 46,
  Shift: 16,
  Control: 17,
  Alt: 18,
  Meta: 91,
  " ": 32,
  Space: 32,
  ArrowLeft: 37,
  ArrowUp: 38,
  ArrowRight: 39,
  ArrowDown: 40,
  Home: 36,
  End: 35,
  PageUp: 33,
  PageDown: 34,
  Insert: 45,
};

/** Only structured input; no paths, commands, desktop names or credentials. */
export function secureDesktopInput(event: StreamInputEvent, sequence: number): Buffer[] | null {
  switch (event.kind) {
    case "key":
      return secureKeyInput(event, sequence);
    case "pointer":
      return securePointerInput(event, sequence);
    case "text":
      return secureTextInput(event.text, sequence);
    case "scroll":
      if (![event.dx, event.dy].every((v) => Number.isFinite(v) && Math.abs(v) <= 32768))
        return null;
      return [command(3, Math.round(event.dx), Math.round(event.dy), 0, sequence)];
    // The secure-desktop broker has no relative, pen or touch command; refuse them.
    default:
      return null;
  }
}

function secureKeyInput(
  event: StreamInputEvent & { kind: "key" },
  sequence: number,
): Buffer[] | null {
  const physical = windowsPhysicalKey(event.code);
  if (event.code && !physical) return null;
  const vk =
    physical?.vk ??
    NAMED_KEYS[event.key] ??
    (/^[a-z0-9]$/i.test(event.key) ? event.key.toUpperCase().charCodeAt(0) : undefined);
  if (!vk) return null;
  return [
    command(1, vk, 0, (event.down === false ? 2 : 0) | (physical?.extended ? 1 : 0), sequence),
  ];
}

function securePointerInput(
  event: StreamInputEvent & { kind: "pointer" },
  sequence: number,
): Buffer[] | null {
  if (
    event.space !== "normalized" ||
    !Number.isFinite(event.x) ||
    !Number.isFinite(event.y) ||
    event.x < 0 ||
    event.x > 16384 ||
    event.y < 0 ||
    event.y > 16384
  )
    return null;
  const button = { left: 1, right: 2, middle: 3 }[event.button ?? "left"];
  return [
    command(
      2,
      Math.round(event.x),
      Math.round(event.y),
      event.down === undefined ? 0 : button | (event.down ? 0 : 4),
      sequence,
    ),
  ];
}

function secureTextInput(value: string, sequence: number): Buffer[] | null {
  const text = normalizeStreamText(value);
  if (text === null) return null;
  const result: Buffer[] = [];
  for (let i = 0; i < text.length; i++) {
    const unit = text.charCodeAt(i);
    if (unit === 13) continue;
    const key = unit === 10;
    result.push(command(key ? 1 : 4, key ? 13 : unit, 0, 0, sequence));
    result.push(command(key ? 1 : 4, key ? 13 : unit, 0, 2, sequence));
  }
  return result;
}
