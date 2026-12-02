import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { afterEach, expect, test, vi } from "vitest";
import {
  createSystemAudioCapture,
  SystemAudioPackets,
  SYSTEM_AUDIO_PACKET_BYTES,
} from "./system-audio.js";
import { SYSTEM_AUDIO_WORKLET } from "./system-audio-worklet.js";
import { runInNewContext } from "node:vm";

afterEach(() => vi.useRealTimers());
function frame(bytes = 8) {
  const packet = Buffer.alloc(4 + bytes);
  packet.writeUInt32LE(bytes);
  return packet;
}
function setup(displayId = "1", timeoutMs = 50) {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    stdin: new PassThrough(),
    kill: vi.fn(),
    exitCode: null,
    signalCode: null,
  });
  const send = vi.fn();
  const onUnavailable = vi.fn();
  const spawnHelper = vi.fn(() => child as unknown as ChildProcessWithoutNullStreams);
  const capture = createSystemAudioCapture({
    helperPath: "/helper",
    displayId,
    spawnHelper,
    send,
    onUnavailable,
    timeoutMs,
  });
  return { child, send, onUnavailable, spawnHelper, capture };
}

test("PCM framing handles split headers/payloads and multiple packets without sample corruption", () => {
  const parser = new SystemAudioPackets();
  const input = Buffer.concat([frame(), frame(16)]);
  expect(parser.push(input.subarray(0, 2))).toEqual([]);
  expect(parser.push(input.subarray(2, 7))).toEqual([]);
  expect(parser.push(input.subarray(7)).map((packet) => packet.length)).toEqual([8, 16]);
});

test.each([0, 4, 9, SYSTEM_AUDIO_PACKET_BYTES + 8, 0xffffffff])(
  "invalid packet length %s fails closed",
  (length) => {
    const header = Buffer.alloc(4);
    header.writeUInt32LE(length);
    expect(() => new SystemAudioPackets().push(header)).toThrow("STREAM_UNAVAILABLE");
  },
);

test("rejects oversized input and non-finite samples", () => {
  expect(() => new SystemAudioPackets().push(Buffer.alloc(110_000))).toThrow("STREAM_UNAVAILABLE");
  const packet = frame();
  packet.writeFloatLE(Infinity, 4);
  expect(() => new SystemAudioPackets().push(packet)).toThrow("STREAM_UNAVAILABLE");
});

test.each(["0", "-1", "1; command", "4294967296", "", "01"])(
  "invalid display identity %s never starts a helper",
  async (displayId) => {
    const { capture, spawnHelper } = setup(displayId);
    expect(await capture.start()).toBe(false);
    expect(spawnHelper).not.toHaveBeenCalled();
    capture.close();
  },
);

test("one ready helper delivers at most one IPC packet and keeps only the latest backlog", async () => {
  const { child, capture, send, spawnHelper } = setup();
  const started = capture.start();
  expect(capture.start()).toBe(started);
  child.stderr.write("rea");
  child.stderr.write("dy\n");
  child.stdout.write(Buffer.concat([frame(), frame(16), frame(24)]));
  expect(await started).toBe(true);
  expect(send).toHaveBeenCalledTimes(1);
  capture.ack(999);
  expect(send).toHaveBeenCalledTimes(1);
  capture.ack(1);
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[1]![0].pcm.length).toBe(24);
  expect(spawnHelper).toHaveBeenCalledExactlyOnceWith("/helper", "1");
  capture.close();
});

test("denied startup remains a silent fallback and never sends PCM", async () => {
  const { child, capture, send, onUnavailable } = setup();
  const started = capture.start();
  child.stderr.write("not-authorized\n");
  expect(await started).toBe(false);
  child.stdout.write(frame());
  expect(send).not.toHaveBeenCalled();
  expect(onUnavailable).not.toHaveBeenCalled();
});

test("successful Mac capture survives a quiet start and delivers sound that begins later", async () => {
  vi.useFakeTimers();
  const { child, capture, send, onUnavailable } = setup();
  const started = capture.start();
  child.stderr.write("ready\n");
  await vi.advanceTimersByTimeAsync(51);
  expect(await started).toBe(true);
  expect(send).not.toHaveBeenCalled();
  expect(onUnavailable).not.toHaveBeenCalled();
  const packet = frame();
  packet.writeFloatLE(0.25, 4);
  packet.writeFloatLE(-0.5, 8);
  child.stdout.write(packet);
  expect(send).toHaveBeenCalledExactlyOnceWith({ sequence: 1, pcm: packet.subarray(4) });
  capture.ack(1);
  await vi.advanceTimersByTimeAsync(51);
  expect(onUnavailable).not.toHaveBeenCalled();
  capture.close();
});

test("process existence and PCM without authorized readiness cannot start capture", async () => {
  vi.useFakeTimers();
  const { child, capture, send, onUnavailable } = setup();
  const started = capture.start();
  child.stdout.write(frame());
  await vi.advanceTimersByTimeAsync(51);
  expect(await started).toBe(false);
  expect(send).not.toHaveBeenCalled();
  expect(onUnavailable).not.toHaveBeenCalled();
});

test("invalid PCM after successful silent startup retires the advertised track", async () => {
  const { child, capture, send, onUnavailable } = setup();
  const started = capture.start();
  child.stderr.write("ready\n");
  expect(await started).toBe(true);
  const packet = frame();
  packet.writeFloatLE(NaN, 4);
  child.stdout.write(packet);
  expect(send).not.toHaveBeenCalled();
  expect(onUnavailable).toHaveBeenCalledOnce();
});

test("helper loss retires a ready stream exactly once and prevents stale audio", async () => {
  const { child, capture, send, onUnavailable } = setup();
  const started = capture.start();
  child.stderr.write("ready\n");
  child.stdout.write(frame());
  await started;
  send.mockClear();
  child.emit("exit", 4);
  child.emit("error", new Error("secret"));
  child.stdout.write(frame());
  capture.ack(1);
  expect(onUnavailable).toHaveBeenCalledTimes(1);
  expect(send).not.toHaveBeenCalled();
});

test("revocation closes the helper and suppresses buffered PCM and late readiness", async () => {
  const { child, capture, send, onUnavailable } = setup();
  const started = capture.start();
  capture.close();
  child.stderr.write("ready\n");
  child.stdout.write(frame());
  expect(await started).toBe(false);
  expect(child.kill).toHaveBeenCalled();
  expect(send).not.toHaveBeenCalled();
  expect(onUnavailable).not.toHaveBeenCalled();
});

test("unacknowledged IPC retires audio rather than buffering indefinitely", async () => {
  vi.useFakeTimers();
  const { child, capture, onUnavailable } = setup();
  const started = capture.start();
  child.stderr.write("ready\n");
  child.stdout.write(frame());
  await started;
  await vi.advanceTimersByTimeAsync(51);
  expect(onUnavailable).toHaveBeenCalledTimes(1);
});

test("worklet preserves stereo, fills silence and bounds its queue", () => {
  let Processor!: new () => {
    port: { onmessage: (event: { data: Float32Array }) => void };
    frames: number;
    process(input: unknown[], output: Float32Array[][]): boolean;
  };
  runInNewContext(SYSTEM_AUDIO_WORKLET, {
    Float32Array,
    AudioWorkletProcessor: class {
      port = {};
    },
    registerProcessor: (_name: string, value: typeof Processor) => {
      Processor = value;
    },
  });
  const processor = new Processor();
  processor.port.onmessage({ data: new Float32Array([0.25, -0.5, 0.5, -0.25]) });
  const output = [new Float32Array(4), new Float32Array(4)];
  expect(processor.process([], [output])).toBe(true);
  expect(Array.from(output[0]!)).toEqual([0.25, 0.5, 0, 0]);
  expect(Array.from(output[1]!)).toEqual([-0.5, -0.25, 0, 0]);
  for (let i = 0; i < 10; i++) processor.port.onmessage({ data: new Float32Array(9600) });
  expect(processor.frames).toBeLessThanOrEqual(9600);
});
