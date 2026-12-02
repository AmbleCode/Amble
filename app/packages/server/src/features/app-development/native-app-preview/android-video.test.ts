import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { expect, test, vi } from "vitest";
import { createAndroidVideoNalParser, startAndroidNativeVideo } from "./android-video.js";
import { createNativeInteractionSession } from "./interaction.js";
import type { OwnedPipedProcess } from "../../../utils/project-process.js";
import type { spawnOwnedPipedProcess } from "../../../utils/project-process.js";

test("Annex-B parser retains split delimiters and rejects invalid or unbounded output", () => {
  const parser = createAndroidVideoNalParser();
  expect(parser.push(new Uint8Array([0, 0]))).toEqual([]);
  expect(parser.push(new Uint8Array([0, 1, 0x67, 0x42, 0, 0]))).toEqual([]);
  const [packet] = parser.push(new Uint8Array([1, 0x65, 1]));
  expect(packet).toMatchObject({ nalType: 7, sequence: 0, codec: "h264" });
  expect([...packet!.bytes]).toEqual([0, 0, 0, 1, 0x67, 0x42]);
  expect(parser.finish()[0]).toMatchObject({ nalType: 5, sequence: 1 });
  expect(() => createAndroidVideoNalParser().push(new Uint8Array([98, 97, 100, 33]))).toThrow(
    "NATIVE_FRAME_INVALID",
  );
  expect(() => createAndroidVideoNalParser().push(new Uint8Array(1024 * 1024 + 1))).toThrow(
    "NATIVE_FRAME_TOO_LARGE",
  );
});

function fixture() {
  const owner = new AbortController();
  const authorize = vi.fn(() => true);
  const session = createNativeInteractionSession({
    projectId: "project",
    workspaceId: "workspace",
    targetId: "target",
    deviceId: "device",
    sessionId: "session",
    grantId: "grant",
    grant: "view",
    leaseSignal: owner.signal,
    authorization: { authorize },
  });
  const stdout = new PassThrough({ highWaterMark: 1024 });
  const stderr = new PassThrough();
  const stop = vi.fn(async () => {
    stdout.end();
    stderr.end();
  });
  const child = Object.assign(new EventEmitter(), {
    stdout,
    stderr,
    exitCode: 0,
    signalCode: null,
    stop,
  });
  const spawn = vi.fn(
    (..._args: Parameters<typeof spawnOwnedPipedProcess>) => child as OwnedPipedProcess,
  );
  const verifyOwnedTarget = vi.fn(async () => true);
  return { owner, session, stdout, stderr, stop, spawn, authorize, verifyOwnedTarget };
}

test("video source is exact emulator scoped and awaits packet delivery before reading more", async () => {
  const f = fixture();
  let release!: () => void;
  const deliver = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  const source = await startAndroidNativeVideo({
    target: { serial: "emulator-5554", verifyOwnedTarget: f.verifyOwnedTarget },
    session: f.session,
    cwd: ".",
    env: {},
    adbExecutable: "adb",
    deliver,
    spawn: f.spawn,
  });
  expect(f.spawn.mock.calls[0]?.[1]).toEqual([
    "-s",
    "emulator-5554",
    "exec-out",
    "screenrecord",
    "--output-format=h264",
    "--bit-rate",
    "4000000",
    "--time-limit",
    "180",
    "-",
  ]);
  f.stdout.write(Buffer.from([0, 0, 1, 0x67, 1, 0, 0, 1, 0x65, 1, 0, 0, 1, 0x41, 1]));
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect(deliver).toHaveBeenCalledTimes(1);
  source.stop();
  release();
  await source.done;
  expect(deliver).toHaveBeenCalledTimes(1);
  expect(f.stop).toHaveBeenCalledTimes(1);
  expect(f.session.signal.aborted).toBe(true);
});

test("source rejects physical device and withdrawn target ownership before spawning", async () => {
  const f = fixture();
  const input = {
    target: { serial: "device-usb", verifyOwnedTarget: f.verifyOwnedTarget },
    session: f.session,
    cwd: ".",
    env: {},
    adbExecutable: "adb",
    deliver: vi.fn(),
    spawn: f.spawn,
  };
  await expect(startAndroidNativeVideo(input)).rejects.toThrow("NATIVE_INPUT_INVALID");
  f.verifyOwnedTarget.mockResolvedValue(false);
  await expect(
    startAndroidNativeVideo({ ...input, target: { ...input.target, serial: "emulator-5554" } }),
  ).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  expect(f.spawn).not.toHaveBeenCalled();
});

test("live authorization revocation aborts blocked packet delivery and awaits owned cleanup", async () => {
  const f = fixture();
  const deliver = vi.fn(
    (_packet, signal: AbortSignal) =>
      new Promise<void>((resolve) => {
        signal.addEventListener("abort", () => resolve(), { once: true });
      }),
  );
  const source = await startAndroidNativeVideo({
    target: { serial: "emulator-5554", verifyOwnedTarget: f.verifyOwnedTarget },
    session: f.session,
    cwd: ".",
    env: {},
    adbExecutable: "adb",
    deliver,
    spawn: f.spawn,
  });
  // Attach before inducing revocation: done intentionally rejects denial.
  const result = expect(source.done).rejects.toThrow("PREVIEW_ACCESS_DENIED");
  f.stdout.write(Buffer.from([0, 0, 1, 0x67, 1, 0, 0, 1, 0x65, 1]));
  await new Promise<void>((resolve) => setImmediate(resolve));
  f.authorize.mockReturnValue(false);
  await result;
  expect(f.stop).toHaveBeenCalledTimes(1);
  expect(f.session.signal.aborted).toBe(true);
});
