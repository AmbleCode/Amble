import type { Writable } from "node:stream";
import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import type { CaptureInputSink } from "../capture-window.js";
import { linuxPhysicalKey } from "./linux-portal-keys.js";

/** Linux evdev codes, scoped to the portal EIS FD rather than /dev/uinput. */
const KEYS: Readonly<Record<string, number>> = {
  Escape: 1,
  "1": 2,
  "2": 3,
  "3": 4,
  "4": 5,
  "5": 6,
  "6": 7,
  "7": 8,
  "8": 9,
  "9": 10,
  "0": 11,
  Backspace: 14,
  Tab: 15,
  q: 16,
  w: 17,
  e: 18,
  r: 19,
  t: 20,
  y: 21,
  u: 22,
  i: 23,
  o: 24,
  p: 25,
  Enter: 28,
  Control: 29,
  a: 30,
  s: 31,
  d: 32,
  f: 33,
  g: 34,
  h: 35,
  j: 36,
  k: 37,
  l: 38,
  Shift: 42,
  z: 44,
  x: 45,
  c: 46,
  v: 47,
  b: 48,
  n: 49,
  m: 50,
  Alt: 56,
  " ": 57,
  Space: 57,
  CapsLock: 58,
  "-": 12,
  _: 12,
  "=": 13,
  "+": 13,
  "[": 26,
  "{": 26,
  "]": 27,
  "}": 27,
  ";": 39,
  ":": 39,
  "'": 40,
  '"': 40,
  "`": 41,
  "~": 41,
  "\\": 43,
  "|": 43,
  ",": 51,
  "<": 51,
  ".": 52,
  ">": 52,
  "/": 53,
  "?": 53,
  F1: 59,
  F2: 60,
  F3: 61,
  F4: 62,
  F5: 63,
  F6: 64,
  F7: 65,
  F8: 66,
  F9: 67,
  F10: 68,
  F11: 87,
  F12: 88,
  ArrowUp: 103,
  ArrowLeft: 105,
  ArrowRight: 106,
  ArrowDown: 108,
  Insert: 110,
  Delete: 111,
  Home: 102,
  End: 107,
  PageUp: 104,
  PageDown: 109,
  Meta: 125,
};

/** LEI1 pointer command: 1 = move, 2 = press, 3 = release. */
function pointerCommand(down: boolean | undefined): number {
  if (down === undefined) return 1;
  return down ? 2 : 3;
}

/** LEI1 button index: 0 = left (also the unbound default), 1 = right, 2 = middle. */
function pointerButtonIndex(button: string | undefined): number {
  if (button === "right") return 1;
  if (button === "middle") return 2;
  return 0;
}

/**
 * Fixed 12-byte local LEI1 command; unknown keys and unbound pointers deny.
 * `pressed` maps a key name to the evdev code its key-down used, so a key-up
 * that omits the physical code still releases the key that was pressed.
 */
export function encodePortalInput(
  event: StreamInputEvent,
  pressed?: ReadonlyMap<string, number>,
): Buffer | null {
  if (event.kind === "text") return null;
  const bytes = Buffer.alloc(12);
  bytes.write("LEI1", 0, "ascii");
  if (event.kind === "pointer") {
    if (event.space !== "normalized") return null;
    bytes[4] = pointerCommand(event.down);
    bytes[5] = pointerButtonIndex(event.button);
    bytes.writeUInt16LE(event.x, 8);
    bytes.writeUInt16LE(event.y, 10);
    return bytes;
  }
  if (event.kind === "scroll") {
    bytes[4] = 6;
    bytes.writeInt16LE(event.dx, 8);
    bytes.writeInt16LE(event.dy, 10);
    return bytes;
  }
  // Relative motion, pen and touch are not part of the portal pipe's command set.
  if (event.kind !== "key") return null;
  // A placed physical code wins; an unplaced one falls back to the key name and is never guessed.
  const code =
    (event.down === false && event.code === undefined ? pressed?.get(event.key) : undefined) ??
    linuxPhysicalKey(event.code) ??
    KEYS[event.key.length === 1 ? event.key.toLowerCase() : event.key];
  if (code === undefined) return null;
  bytes[4] = event.down === false ? 5 : 4;
  bytes.writeUInt16LE(code, 6);
  return bytes;
}

/** One bound stream session may write to this consented portal owner pipe. */
export function createPortalInputSink(input: {
  leaseId: string;
  pipe: Writable;
  isReady(): boolean;
  scrollReady: boolean;
}): CaptureInputSink {
  let bound: string | null = null;
  let unavailable: (() => void) | null = null;
  /** Key name to the evdev code its key-down used; cleared with the binding. */
  const pressed = new Map<string, number>();
  const fail = () => {
    bound = null;
    pressed.clear();
    unavailable?.();
    unavailable = null;
  };
  input.pipe.on("error", fail);
  input.pipe.on("close", fail);
  return {
    startSession: (sessionId, target) => {
      if (bound || !input.isReady() || target.portalLeaseId !== input.leaseId) return false;
      bound = sessionId;
      pressed.clear();
      unavailable = target.onUnavailable ?? null;
      return true;
    },
    endSession: (sessionId) => {
      if (bound === sessionId) {
        bound = null;
        pressed.clear();
        unavailable = null;
      }
    },
    applyInput: (sessionId, event) => {
      if (bound !== sessionId || !input.isReady())
        return { status: "denied", code: "STREAM_UNAVAILABLE" };
      const command = encodePortalInput(event, pressed);
      if (!command) return { status: "denied", code: "STREAM_INPUT_DENIED" };
      if (event.kind === "scroll" && !input.scrollReady)
        return { status: "denied", code: "STREAM_INPUT_DENIED" };
      if (input.pipe.writableLength + command.length > 4096)
        return { status: "denied", code: "STREAM_UNAVAILABLE" };
      try {
        input.pipe.write(command);
        if (event.kind === "key") {
          if (event.down === false) pressed.delete(event.key);
          else pressed.set(event.key, command.readUInt16LE(6));
        }
        return { status: "accepted" };
      } catch {
        fail();
        return { status: "denied", code: "STREAM_UNAVAILABLE" };
      }
    },
    close: () => {
      input.pipe.off("error", fail);
      input.pipe.off("close", fail);
      bound = null;
      pressed.clear();
      unavailable = null;
    },
  };
}
