import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { expect, test, vi } from "vitest";
import { startAndroidRuntimeConsole } from "./runtime-console-android.js";
import { launchIosAppConsole } from "./runtime-console-ios.js";
import type { NativeLaunchObservations } from "./workspace-host.js";

function fixture() {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    exitCode: null,
    signalCode: null,
    stop: vi.fn(async () => {
      child.stdout.end();
      child.stderr.end();
    }),
  });
  const observations: NativeLaunchObservations = {
    step: vi.fn(),
    runtime: vi.fn(),
    runtimeState: vi.fn(),
  };
  const spawn = vi.fn(() => child) as unknown as NonNullable<
    Parameters<typeof startAndroidRuntimeConsole>[0]["spawn"]
  >;
  const common = {
    cwd: process.cwd(),
    env: {},
    signal: new AbortController().signal,
    authorize: () => true,
    verifyTarget: async () => true,
    observations,
    spawn,
  };
  return { child, observations, spawn, common };
}

test("Android reads only the admitted app PID and stops accepting output when its process identity changes", async () => {
  const f = fixture();
  let start = "123";
  const run = vi.fn(async (_executable: string, args: readonly string[]) => {
    let stdout = `42 (app) S ${Array.from({ length: 18 }, () => "0").join(" ")} ${start}\n`;
    if (args.includes("pidof")) stdout = "42\n";
    else if (args.includes("date")) stdout = "10-24T12:00:00.000000000\n";
    else if (args.at(-1)?.endsWith("cmdline")) stdout = "com.example.app\0";
    return { exitCode: 0, stderr: "", stdout };
  });
  const source = await startAndroidRuntimeConsole({
    ...f.common,
    adb: "adb",
    serial: "emulator-5554",
    applicationId: "com.example.app",
    run,
  });
  expect(f.spawn).toHaveBeenCalledWith(
    "adb",
    ["-s", "emulator-5554", "logcat", "--pid=42", "-v", "threadtime", "-T", "10-24 12:00:00.000"],
    expect.any(Object),
  );
  try {
    f.child.stdout.write(
      "10-24 12:00:00.001 99 99 E Other: private other app\n10-24 12:00:00.001 42 43 W App: app warning\n",
    );
    await vi.waitFor(() => expect(f.observations.runtime).toHaveBeenCalledOnce());
    const event = vi.mocked(f.observations.runtime).mock.calls[0]![0];
    expect(event).toMatchObject({ source: "android-logcat", level: "warning" });
    expect(Buffer.from(event.chunk).toString()).toBe("app warning\n");
    start = "456";
    f.child.stdout.write("10-24 12:00:00.002 42 43 E App: new process private bytes\n");
    await vi.waitFor(() =>
      expect(f.observations.runtimeState).toHaveBeenCalledWith({
        state: "unavailable",
        code: "NATIVE_CONSOLE_SCOPE_LOST",
      }),
    );
    expect(f.observations.runtime).toHaveBeenCalledOnce();
  } finally {
    await source?.stop();
  }
});

test("iOS uses public exact-app console only after an owned launch handshake", async () => {
  const f = fixture();
  const fallback = vi.fn(async () => ({ exitCode: 0, stdout: "", stderr: "" }));
  const run = vi.fn(async () => ({ exitCode: 0, stdout: "usage: --console-pty", stderr: "" }));
  const simulatorId = "AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE";
  const starting = launchIosAppConsole({
    ...f.common,
    simulatorId,
    bundleId: "com.example.app",
    fallback,
    run,
  });
  await vi.waitFor(() => expect(f.spawn).toHaveBeenCalledOnce());
  f.child.stdout.write("com.example.app: 12\n");
  const launched = await starting;
  try {
    expect(f.spawn).toHaveBeenCalledWith(
      "xcrun",
      ["simctl", "launch", "--console-pty", simulatorId, "com.example.app"],
      expect.any(Object),
    );
    expect(fallback).not.toHaveBeenCalled();
    f.child.stderr.write("TypeError at lib/main.dart:5:2\n");
    await vi.waitFor(() =>
      expect(f.observations.runtime).toHaveBeenCalledWith(
        expect.objectContaining({ source: "app-stderr" }),
      ),
    );
  } finally {
    await launched.source?.stop();
  }
});

const helpWithConsole = async () => ({ exitCode: 0, stdout: "usage: --console-pty", stderr: "" });
const ownedSimulator = {
  simulatorId: "AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE",
  bundleId: "com.example.app",
};

test("iOS console asks simctl not to hold back its launch line on a pipe", async () => {
  const f = fixture();
  const starting = launchIosAppConsole({
    ...f.common,
    ...ownedSimulator,
    env: { PATH: "/usr/bin" },
    fallback: vi.fn(),
    run: helpWithConsole,
  });
  await vi.waitFor(() => expect(f.spawn).toHaveBeenCalledOnce());
  f.child.stdout.write("com.example.app: 12\n");
  const launched = await starting;
  try {
    expect(vi.mocked(f.spawn).mock.calls[0]![2]).toMatchObject({
      env: { PATH: "/usr/bin", NSUnbufferedIO: "YES" },
    });
  } finally {
    await launched.source?.stop();
  }
});

test("a console that never reports the launch keeps the ordinary owned app launch", async () => {
  const f = fixture();
  const fallback = vi.fn(async () => ({ exitCode: 0, stdout: "launched", stderr: "" }));
  const starting = launchIosAppConsole({
    ...f.common,
    ...ownedSimulator,
    fallback,
    run: helpWithConsole,
  });
  await vi.waitFor(() => expect(f.spawn).toHaveBeenCalledOnce());
  f.child.stdout.write("app output without a launch line\n");
  f.child.emit("exit", 0, null);
  const result = await starting;
  expect(result.source).toBeUndefined();
  expect(result.result.stdout).toBe("launched");
  expect(f.child.stop).toHaveBeenCalledOnce();
  expect(fallback).toHaveBeenCalledOnce();
  expect(vi.mocked(f.observations.runtimeState).mock.calls.at(-1)![0]).toEqual({
    state: "unavailable",
    code: "NATIVE_CONSOLE_UNAVAILABLE",
  });
});

test("a console that loses its owned simulator refuses instead of launching another way", async () => {
  const f = fixture();
  let owned = true;
  const fallback = vi.fn(async () => ({ exitCode: 0, stdout: "", stderr: "" }));
  const starting = launchIosAppConsole({
    ...f.common,
    ...ownedSimulator,
    verifyTarget: async () => owned,
    fallback,
    run: helpWithConsole,
  });
  const refused = expect(starting).rejects.toThrow("NATIVE_IOS_LAUNCH_FAILED");
  await vi.waitFor(() => expect(f.spawn).toHaveBeenCalledOnce());
  owned = false;
  f.child.stdout.write("com.example.app: 12\n");
  await refused;
  expect(fallback).not.toHaveBeenCalled();
});

test("missing public iOS console support preserves the ordinary app launch without a broad log fallback", async () => {
  const f = fixture();
  const fallback = vi.fn(async () => ({ exitCode: 0, stdout: "launched", stderr: "" }));
  const result = await launchIosAppConsole({
    ...f.common,
    simulatorId: "AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE",
    bundleId: "com.example.app",
    fallback,
    run: async () => ({ exitCode: 0, stdout: "old help", stderr: "" }),
  });
  expect(result.source).toBeUndefined();
  expect(fallback).toHaveBeenCalledOnce();
  expect(f.spawn).not.toHaveBeenCalled();
  expect(f.observations.runtimeState).toHaveBeenCalledWith({
    state: "unavailable",
    code: "NATIVE_CONSOLE_UNAVAILABLE",
  });
});
