import { expect, test } from "vitest";
import {
  SecureDesktopDecoder,
  secureDesktopHello,
  secureDesktopInput,
  type SecureDesktopPacket,
} from "./transport.js";

function packet(flags: number, pixels = false) {
  const width = pixels ? 320 : 0,
    height = pixels ? 200 : 0;
  const buffer = Buffer.alloc(24 + width * height * 4);
  buffer.write("LWF1");
  buffer.writeUInt32LE(buffer.length - 24, 4);
  buffer.writeUInt32LE(width, 8);
  buffer.writeUInt32LE(height, 12);
  buffer.writeUInt32LE(10, 16);
  buffer.writeUInt32LE(flags, 20);
  return buffer;
}
test("decodes fragmented secure frames and normal desktop status with bounded storage", () => {
  const received: SecureDesktopPacket[] = [];
  const decoder = new SecureDesktopDecoder((value) => received.push(value));
  const input = Buffer.concat([packet(0), packet(3, true), packet(0)]);
  for (let i = 0; i < input.length; i += 1111) decoder.push(input.subarray(i, i + 1111));
  expect(received.map((value) => value.secure)).toEqual([false, true, false]);
  expect(received[1]?.rgba?.length).toBe(320 * 200 * 4);
});
test.each([2, 4, 7, 0xffffffff])(
  "rejects unrecognized frame flags %s before allocation",
  (flags) => {
    expect(() => new SecureDesktopDecoder(() => {}).push(packet(flags))).toThrow(
      "STREAM_UNAVAILABLE",
    );
  },
);
test("rejects oversized lengths, normal-desktop pixels and invalid screen geometry", () => {
  const oversized = packet(3);
  oversized.writeUInt32LE(0xffffffff, 4);
  for (const input of [oversized, packet(0, true)])
    expect(() => new SecureDesktopDecoder(() => {}).push(input)).toThrow();
  const selection = {
    sessionId: "owner",
    control: true,
    screenBounds: { x: -1280, y: 0, width: 1280, height: 720 },
  };
  expect(secureDesktopHello(selection).readInt32LE(4)).toBe(-1280);
  expect(secureDesktopHello({ ...selection, control: false }).readUInt32LE(20)).toBe(0);
  expect(() =>
    secureDesktopHello({
      ...selection,
      screenBounds: { ...selection.screenBounds, width: Infinity },
    }),
  ).toThrow();
});
test("serializes only bounded normalized input and preserves physical codes", () => {
  expect(secureDesktopInput({ kind: "pointer", x: 0, y: 0, space: "screen" }, 2)).toBeNull();
  expect(
    secureDesktopInput({ kind: "key", key: "a", code: "Unrecognized", down: true }, 2),
  ).toBeNull();
  const key = secureDesktopInput(
    { kind: "key", key: "x", code: "ControlRight", down: false },
    2,
  )![0]!;
  expect(key.readInt32LE(8)).toBe(163);
  expect(key.readUInt32LE(16)).toBe(3);
  const text = secureDesktopInput({ kind: "text", text: "🙂\n" }, 4)!;
  expect(text).toHaveLength(6);
  expect(text[4]!.readUInt32LE(4)).toBe(1);
  expect(text[4]!.readInt32LE(8)).toBe(13);
});
