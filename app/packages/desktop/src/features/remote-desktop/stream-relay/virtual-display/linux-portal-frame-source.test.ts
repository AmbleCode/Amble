import { PassThrough } from "node:stream";
import { describe, expect, test, vi } from "vitest";
import { PortalFrameSource } from "./linux-portal-frame-source.js";

function encoded(sequence: number): Buffer {
  const width = 320;
  const height = 200;
  const size = width * height * 4;
  const frame = Buffer.alloc(20 + size, sequence);
  frame.write("LVR1", 0);
  frame.writeUInt16LE(width, 4);
  frame.writeUInt16LE(height, 6);
  frame.writeUInt32LE(width * 4, 8);
  frame.writeUInt32LE(size, 12);
  frame.writeUInt32LE(sequence, 16);
  return frame;
}

describe("portal frame source", () => {
  test("waits for a real frame, pauses producer until the exact session ACK, then resumes", async () => {
    const pipe = new PassThrough();
    const send = vi.fn();
    const ended = vi.fn();
    const source = new PortalFrameSource(pipe, "lease-1", ended);
    const ready = source.waitForFirstFrame();
    pipe.write(encoded(1));
    await ready;
    const detach = source.attach(send);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[0]?.[0].sequence).toBe(1);
    expect(pipe.isPaused()).toBe(true);
    expect(source.ack("old-lease", 1)).toBe(false);
    expect(source.ack("lease-1", 2)).toBe(false);
    expect(pipe.isPaused()).toBe(true);
    expect(source.ack("lease-1", 1)).toBe(true);
    expect(pipe.isPaused()).toBe(false);
    pipe.write(encoded(2));
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1]?.[0].sequence).toBe(2);
    detach();
    source.close();
    expect(source.ack("lease-1", 2)).toBe(false);
    expect(ended).not.toHaveBeenCalled();
  });

  test("times out before a frame without exposing child data", async () => {
    vi.useFakeTimers();
    try {
      const pipe = new PassThrough();
      const ended = vi.fn();
      const source = new PortalFrameSource(pipe, "lease-2", ended, 20);
      const rejected = expect(source.waitForFirstFrame()).rejects.toThrow("PORTAL_FRAME_TIMEOUT");
      await vi.advanceTimersByTimeAsync(20);
      await rejected;
      expect(ended).toHaveBeenCalledWith("timeout");
      pipe.write(encoded(1));
      source.close();
    } finally {
      vi.useRealTimers();
    }
  });

  test("invalid frame ends this source and blocks late ACKs", async () => {
    const pipe = new PassThrough();
    const ended = vi.fn();
    const source = new PortalFrameSource(pipe, "lease-3", ended);
    const ready = source.waitForFirstFrame();
    pipe.write(Buffer.from("bad frame data that reaches header"));
    await expect(ready).rejects.toThrow("PORTAL_FRAME_INVALID_FRAME");
    expect(ended).toHaveBeenCalledWith("invalid-frame");
    expect(source.ack("lease-3", 1)).toBe(false);
  });

  test("first-frame readiness rejects when renderer delivery fails", async () => {
    const pipe = new PassThrough();
    const ended = vi.fn();
    const source = new PortalFrameSource(pipe, "lease-4", ended);
    const ready = source.waitForFirstFrame();
    pipe.write(encoded(1));
    await ready;
    function failingAttach(): never {
      throw new Error("raw IPC error");
    }
    expect(() => source.attach(failingAttach)).toThrow("PORTAL_FRAME_DELIVERY_FAILED");
    expect(ended).toHaveBeenCalledWith("invalid-frame");
  });

  test("destroyed child pipe retires immediately without a clean end", async () => {
    const pipe = new PassThrough();
    const ended = vi.fn();
    const source = new PortalFrameSource(pipe, "lease-5", ended);
    const rejected = expect(source.waitForFirstFrame()).rejects.toThrow("PORTAL_FRAME_CHILD_ENDED");
    pipe.destroy();
    await rejected;
    expect(ended).toHaveBeenCalledExactlyOnceWith("child-ended");
  });
});
