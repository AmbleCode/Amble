import { describe, expect, test, vi } from "vitest";
import {
  PortalFrameDecoder,
  PortalFrameMailbox,
  PORTAL_FRAME_HEADER_BYTES,
} from "./linux-portal-frame.js";

function encoded(width = 320, height = 200, sequence = 1): Buffer {
  const size = width * height * 4;
  const bytes = Buffer.alloc(PORTAL_FRAME_HEADER_BYTES + size, 0x36);
  bytes.write("LVR1", 0, "ascii");
  bytes.writeUInt16LE(width, 4);
  bytes.writeUInt16LE(height, 6);
  bytes.writeUInt32LE(width * 4, 8);
  bytes.writeUInt32LE(size, 12);
  bytes.writeUInt32LE(sequence, 16);
  return bytes;
}

describe("portal frame decoder", () => {
  test("reads split headers and pixels without losing frame boundaries", () => {
    const received = vi.fn();
    const decoder = new PortalFrameDecoder(received);
    const first = encoded(320, 200, 8);
    const second = encoded(320, 200, 9);
    decoder.push(first.subarray(0, 7));
    decoder.push(first.subarray(7, 601));
    decoder.push(Buffer.concat([first.subarray(601), second]));
    expect(received).toHaveBeenCalledTimes(2);
    expect(received.mock.calls[0]?.[0]).toMatchObject({ width: 320, height: 200, sequence: 8 });
    expect(received.mock.calls[1]?.[0]).toMatchObject({ width: 320, height: 200, sequence: 9 });
    expect(received.mock.calls[1]?.[0].rgba).toHaveLength(320 * 200 * 4);
  });

  test.each([
    ["wrong magic", (b: Buffer) => b.write("NOPE", 0)],
    ["short width", (b: Buffer) => b.writeUInt16LE(0, 4)],
    ["oversize width", (b: Buffer) => b.writeUInt16LE(2561, 4)],
    ["wrong stride", (b: Buffer) => b.writeUInt32LE(1, 8)],
    ["wrong size", (b: Buffer) => b.writeUInt32LE(20, 12)],
  ])("rejects %s before allocating pixels", (_label, alter) => {
    const received = vi.fn();
    const decoder = new PortalFrameDecoder(received);
    const frame = encoded();
    alter(frame);
    expect(() => decoder.push(frame)).toThrow("PORTAL_FRAME_INVALID");
    expect(received).not.toHaveBeenCalled();
    expect(() => decoder.push(encoded())).toThrow("PORTAL_FRAME_INVALID");
  });
});

test("portal frame mailbox drops stale frames while one IPC awaits acknowledgement", () => {
  const send = vi.fn();
  const pause = vi.fn();
  const mailbox = new PortalFrameMailbox("session-a", send, pause);
  const frame = (sequence: number) => ({
    width: 320,
    height: 200,
    sequence,
    rgba: Buffer.alloc(4),
  });
  mailbox.offer(frame(1));
  mailbox.offer(frame(2));
  mailbox.offer(frame(3));
  expect(send.mock.calls.map(([, sent]) => sent.sequence)).toEqual([1]);
  expect(pause).toHaveBeenLastCalledWith(true);
  expect(mailbox.ack("session-b", 1)).toBe(false);
  expect(mailbox.ack("session-a", 2)).toBe(false);
  expect(mailbox.ack("session-a", 1)).toBe(true);
  expect(send.mock.calls.map(([, sent]) => sent.sequence)).toEqual([1, 3]);
  expect(mailbox.ack("session-a", 3)).toBe(true);
  expect(pause).toHaveBeenLastCalledWith(false);
  mailbox.close();
  mailbox.offer(frame(4));
  expect(mailbox.ack("session-a", 3)).toBe(false);
  expect(send).toHaveBeenCalledTimes(2);
});

test("portal frame mailbox closes after IPC delivery failure", () => {
  const pause = vi.fn();
  const send = vi.fn(() => {
    throw new Error("raw renderer error");
  });
  const mailbox = new PortalFrameMailbox("session-a", send, pause);
  const frame = { width: 320, height: 200, sequence: 1, rgba: Buffer.alloc(4) };
  expect(() => mailbox.offer(frame)).toThrow("PORTAL_FRAME_DELIVERY_FAILED");
  expect(mailbox.ack("session-a", 1)).toBe(false);
  mailbox.offer(frame);
  expect(send).toHaveBeenCalledTimes(1);
  expect(pause).toHaveBeenLastCalledWith(true);
});
