import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import type { ChildProcessWithoutNullStreams } from "node:child_process";
import { expect, test, vi } from "vitest";

vi.mock("electron", () => ({ app: { isPackaged: false, getAppPath: () => "/app" } }));

import { startMacSystemAudio } from "./macos-system-audio.js";

test("Mac helper accepts only an exact display ID and bounded PCM frames", async () => {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    killed: false,
    kill: vi.fn(),
  }) as unknown as ChildProcessWithoutNullStreams;
  const spawnHelper = vi.fn(() => child);
  const frames: Uint8Array[] = [];
  const ended = vi.fn();
  expect(
    await startMacSystemAudio("screen:1:0", (frame) => frames.push(frame), ended, { spawnHelper }),
  ).toBeNull();
  expect(spawnHelper).not.toHaveBeenCalled();

  const started = startMacSystemAudio("1", (frame) => frames.push(frame), ended, { spawnHelper });
  const packet = Buffer.alloc(12);
  packet.writeUInt32LE(8, 0);
  packet.writeFloatLE(0.25, 4);
  packet.writeFloatLE(-0.5, 8);
  child.stdout.write(packet.subarray(0, 3));
  child.stdout.write(packet.subarray(3));
  const session = await started;
  expect(session).not.toBeNull();
  expect(spawnHelper).toHaveBeenCalledWith("1");
  expect(frames).toHaveLength(1);
  expect(Buffer.from(frames[0]!)).toEqual(packet.subarray(4));
  child.emit("exit", 0);
  expect(ended).toHaveBeenCalledOnce();
  session?.close();
});

test("Mac helper rejects an oversized frame before forwarding audio", async () => {
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    killed: false,
    kill: vi.fn(),
  }) as unknown as ChildProcessWithoutNullStreams;
  const onFrame = vi.fn();
  const result = startMacSystemAudio("1", onFrame, vi.fn(), { spawnHelper: () => child });
  const header = Buffer.alloc(4);
  header.writeUInt32LE(100_000);
  child.stdout.write(header);
  expect(await result).toBeNull();
  expect(onFrame).not.toHaveBeenCalled();
});
