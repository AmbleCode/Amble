import { expect, test, vi } from "vitest";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { runNativeCommand, runNativeBinaryCommand } from "./command.js";

const options = () => ({
  cwd: process.cwd(),
  env: { ...process.env },
  signal: new AbortController().signal,
  timeoutMs: 10_000,
});

test("observes only accepted chunks without allowing mutation or observer failure to change results", async () => {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    exitCode: null as number | null,
    signalCode: null,
    stop: vi.fn(async () => {}),
  });
  const observed: string[] = [];
  const pending = runNativeCommand(
    "fixture",
    [],
    {
      ...options(),
      onOutput(output) {
        observed.push(`${output.stream}:${Buffer.from(output.chunk).toString()}`);
        output.chunk.fill(0);
        throw new Error("observer");
      },
    },
    (() => child) as NonNullable<Parameters<typeof runNativeCommand>[3]>,
  );
  child.stdout.end("out");
  child.stderr.end("err");
  child.emit("exit", 7);
  expect(await pending).toEqual({ exitCode: 7, stdout: "out", stderr: "err" });
  expect(observed).toEqual(["stdout:out", "stderr:err"]);
  expect(child.stop).toHaveBeenCalledOnce();
});

test("output limit rejects the overflowing chunk before observation", async () => {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    exitCode: null as number | null,
    signalCode: null,
    stop: vi.fn(async () => {}),
  });
  const onOutput = vi.fn();
  const pending = runNativeCommand(
    "fixture",
    [],
    { ...options(), maxOutputBytes: 3, onOutput },
    (() => child) as NonNullable<Parameters<typeof runNativeCommand>[3]>,
  );
  child.stdout.end("oversized");
  child.stderr.end();
  child.emit("exit", 0);
  await expect(pending).rejects.toMatchObject({ code: "NATIVE_COMMAND_OUTPUT_LIMIT" });
  expect(onOutput).not.toHaveBeenCalled();
  expect(child.stop).toHaveBeenCalledOnce();
});

test("waits for final pipe output when process exit precedes stream end", async () => {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    exitCode: null as number | null,
    signalCode: null,
    stop: vi.fn(async () => {}),
  });
  const spawn = vi.fn(() => child) as unknown as NonNullable<
    Parameters<typeof runNativeCommand>[3]
  >;
  const pending = runNativeCommand("fixture", [], options(), spawn);
  child.exitCode = 0;
  child.emit("exit", 0);
  await Promise.resolve();
  await Promise.resolve();
  child.stdout.end("final bytes");
  child.stderr.end("final diagnostics");
  expect(await pending).toEqual({
    exitCode: 0,
    stdout: "final bytes",
    stderr: "final diagnostics",
  });
  expect(child.stop).toHaveBeenCalledOnce();
});

test("rejects cmd expansion and control characters before creating a wrapper process", async () => {
  const spawn = vi.fn();
  for (const executable of ["C:/project&other/gradlew.bat", "C:/%SECRET%/gradlew.bat"]) {
    await expect(
      runNativeCommand(executable, [":app:assembleDebug"], options(), spawn),
    ).rejects.toMatchObject({ code: "NATIVE_COMMAND_INVALID" });
  }
  await expect(
    runNativeCommand("C:/project/gradlew.bat", ["task|other"], options(), spawn),
  ).rejects.toMatchObject({ code: "NATIVE_COMMAND_INVALID" });
  expect(spawn).not.toHaveBeenCalled();
});

test("executes a real owned command and captures bounded separate output", async () => {
  const result = await runNativeCommand(
    process.execPath,
    ["-e", "process.stdout.write('native-ok');process.stderr.write('diagnostic');"],
    options(),
  );
  expect(result).toEqual({ exitCode: 0, stdout: "native-ok", stderr: "diagnostic" });
});

test("preserves binary capture bytes without UTF-8 conversion", async () => {
  const result = await runNativeBinaryCommand(
    process.execPath,
    ["-e", "process.stdout.write(Buffer.from([0,255,128,137,80,78,71]));"],
    options(),
  );
  expect([...result.stdout]).toEqual([0, 255, 128, 137, 80, 78, 71]);
});

test("cancels a live owned command and awaits termination", async () => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 400);
  try {
    await expect(
      runNativeCommand(process.execPath, ["-e", "setInterval(()=>{},1000)"], {
        ...options(),
        signal: controller.signal,
      }),
    ).rejects.toMatchObject({ code: "NATIVE_COMMAND_CANCELLED" });
  } finally {
    clearTimeout(timer);
  }
});

test("rejects already cancelled work before process creation", async () => {
  const controller = new AbortController();
  controller.abort();
  await expect(
    runNativeCommand("must-not-execute", [], { ...options(), signal: controller.signal }),
  ).rejects.toMatchObject({ code: "NATIVE_COMMAND_CANCELLED" });
});

test("bounds output and time of real child processes", async () => {
  await expect(
    runNativeCommand(
      process.execPath,
      ["-e", "process.stdout.write('x'.repeat(65536));setInterval(()=>{},1000)"],
      { ...options(), maxOutputBytes: 1024 },
    ),
  ).rejects.toMatchObject({ code: "NATIVE_COMMAND_OUTPUT_LIMIT" });
  await expect(
    runNativeCommand(process.execPath, ["-e", "setInterval(()=>{},1000)"], {
      ...options(),
      timeoutMs: 250,
    }),
  ).rejects.toMatchObject({ code: "NATIVE_COMMAND_TIMEOUT" });
});

test("a long build keeps running past the limit and keeps only the first part", async () => {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    exitCode: null as number | null,
    signalCode: null,
    stop: vi.fn(async () => {}),
  });
  const onOutput = vi.fn();
  const pending = runNativeCommand(
    "fixture",
    [],
    { ...options(), maxOutputBytes: 3, discardExcessOutput: true, onOutput },
    (() => child) as NonNullable<Parameters<typeof runNativeCommand>[3]>,
  );
  child.stdout.write("out");
  child.stdout.end("more output");
  child.stderr.end();
  child.emit("exit", 0);
  expect(await pending).toEqual({ exitCode: 0, stdout: "out", stderr: "" });
  expect(onOutput).toHaveBeenCalledTimes(2);
});
