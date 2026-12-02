import { EventEmitter } from "node:events";
import { PassThrough, Writable } from "node:stream";
import { afterEach, expect, test, vi } from "vitest";
import type { OwnedPipedProcess } from "../../../utils/project-process.js";
import { startFlutterRunner } from "./flutter-runner.js";

afterEach(() => vi.useRealTimers());
function fixture(
  overrides: {
    wrongDevice?: boolean;
    reloadCode?: number;
    wrongDirectory?: boolean;
    withholdRestartAck?: boolean;
    beforeRestartAck?: (stdout: PassThrough) => void;
  } = {},
) {
  const commands: Array<{ id: number; method: string; params: Record<string, unknown> }> = [];
  const processes: Array<{
    stdout: PassThrough;
    stderr: PassThrough;
    stop: ReturnType<typeof vi.fn>;
  }> = [];
  const push = (stdout: PassThrough, event: string, params: Record<string, unknown>) =>
    stdout.write(JSON.stringify([{ event, params }]) + "\n");
  const spawn = vi.fn((_command: string, args: readonly string[]) => {
    const child = new EventEmitter();
    const stdout = new PassThrough(),
      stderr = new PassThrough();
    const stdin = new Writable({
      write(chunk, _encoding, callback) {
        const request = JSON.parse(chunk.toString())[0];
        commands.push(request);
        const result =
          request.method === "app.restart" ? { code: overrides.reloadCode ?? 0 } : true;
        queueMicrotask(() => {
          if (request.method === "app.restart") overrides.beforeRestartAck?.(stdout);
          if (request.method === "app.restart" && overrides.withholdRestartAck) return;
          stdout.write(JSON.stringify([{ id: request.id, result }]) + "\n");
        });
        callback();
      },
    });
    const stop = vi.fn(async () => {
      stdout.end();
      stderr.end();
      child.emit("close", 0);
    });
    Object.assign(child, { stdin, stdout, stderr, stop, exitCode: null, signalCode: null });
    processes.push({ stdout, stderr, stop });
    queueMicrotask(() => {
      push(stdout, "app.start", {
        appId: `app-${processes.length}`,
        directory: overrides.wrongDirectory ? "/outside" : "/project",
        deviceId: overrides.wrongDevice ? "unowned" : "emulator-5600",
        mode: "debug",
        launchMode: args.includes("attach") ? "attach" : "run",
      });
      push(stdout, "app.started", { appId: `app-${processes.length}` });
    });
    return child as unknown as OwnedPipedProcess;
  });
  const observations = { step: vi.fn(), runtime: vi.fn(), runtimeState: vi.fn() };
  const controller = new AbortController();
  const input = {
    root: "/project",
    signal: controller.signal,
    authorize: () => true,
    sdk: { root: "/sdk", dart: "/sdk/dart", snapshot: "/sdk/flutter_tools.snapshot" },
    deviceId: "emulator-5600",
    environment: {},
    observations,
    spawn,
  };
  return { input, controller, commands, processes, observations, push };
}
test("runs actual machine argv without package setup and correlates reload/stop", async () => {
  const f = fixture();
  const runner = await startFlutterRunner(f.input);
  expect(f.input.spawn.mock.calls[0]?.[1]).toEqual(
    expect.arrayContaining(["run", "--machine", "--no-pub", "--device-id", "emulator-5600"]),
  );
  await runner.reload("hot-reload", new AbortController().signal);
  await runner.reload("hot-restart", new AbortController().signal);
  expect(
    f.commands
      .filter((command) => command.method === "app.restart")
      .map((command) => command.params.fullRestart),
  ).toEqual([false, true]);
  await runner.stop();
  await runner.stop();
  expect(f.processes[0]!.stop).toHaveBeenCalledOnce();
  expect(f.commands.some((command) => command.method === "app.stop")).toBe(true);
});
test.each([{ wrongDevice: true }, { wrongDirectory: true }])(
  "rejects wrong launch identity %j and cleans owned process",
  async (overrides) => {
    const f = fixture(overrides);
    await expect(startFlutterRunner(f.input)).rejects.toThrow();
    expect(f.processes[0]!.stop).toHaveBeenCalledOnce();
  },
);
test("keeps the app running on rejected reload and filters another app's logs", async () => {
  const f = fixture({ reloadCode: 1 });
  const runner = await startFlutterRunner(f.input);
  runner.confirmApplicationIdentity("dev.example.sample");
  f.push(f.processes[0]!.stdout, "app.log", { appId: "other", log: "must not forward" });
  f.push(f.processes[0]!.stdout, "app.log", { appId: "app-1", log: "owned output" });
  await expect(runner.reload("hot-reload", new AbortController().signal)).rejects.toThrow();
  expect(runner.signal.aborted).toBe(false);
  expect(f.observations.runtime).toHaveBeenCalledOnce();
  expect(f.processes[0]!.stop).not.toHaveBeenCalled();
  await runner.stop();
});
test("runtime bytes wait for admitted platform artifact identity", async () => {
  const f = fixture();
  const runner = await startFlutterRunner(f.input);
  f.push(f.processes[0]!.stdout, "app.log", { appId: "app-1", log: "early app output" });
  expect(f.observations.runtime).not.toHaveBeenCalled();
  runner.confirmApplicationIdentity("dev.example.sample");
  expect(f.observations.runtime).toHaveBeenCalledOnce();
  await runner.stop();
});
test("owned reattach requires admitted app identity and retained loopback service", async () => {
  const f = fixture();
  const runner = await startFlutterRunner(f.input);
  await expect(runner.reattach()).rejects.toThrow("NATIVE_TARGET_DENIED");
  runner.confirmApplicationIdentity("dev.example.sample");
  f.push(f.processes[0]!.stdout, "app.debugPort", {
    appId: "app-1",
    wsUri: "ws://127.0.0.1:54001/secret/ws",
  });
  await runner.reattach();
  expect(f.input.spawn.mock.calls[1]?.[1]).toEqual(
    expect.arrayContaining([
      "attach",
      "--app-id",
      "dev.example.sample",
      "--debug-url",
      "ws://127.0.0.1:54001/secret/ws",
    ]),
  );
  expect(f.processes[0]!.stop).toHaveBeenCalledOnce();
  await runner.stop();
});
test("revocation terminates the owned process and suppresses late output", async () => {
  const f = fixture();
  const runner = await startFlutterRunner(f.input);
  f.controller.abort();
  await runner.stop();
  expect(runner.signal.aborted).toBe(true);
  expect(f.processes[0]!.stop).toHaveBeenCalledOnce();
  await expect(runner.reload("hot-reload", new AbortController().signal)).rejects.toThrow();
});
test("host-selected launcher wraps the actual Dart process", async () => {
  const f = fixture();
  const launcher = {
    executable: "/verified/amble-build",
    args: ["run", "task", "--"],
    workspaceRoot: "/project",
  };
  const runner = await startFlutterRunner({ ...f.input, launcher });
  expect(f.input.spawn.mock.calls[0]?.[0]).toBe(launcher.executable);
  expect(f.input.spawn.mock.calls[0]?.[1]?.slice(0, 5)).toEqual([
    "run",
    "task",
    "--",
    "/sdk/dart",
    "/sdk/flutter_tools.snapshot",
  ]);
  await runner.stop();
});
test("reload compiler lines reach the active collector before acknowledgement settles", async () => {
  const f = fixture({
    reloadCode: 1,
    beforeRestartAck(stdout) {
      stdout.write(
        JSON.stringify([
          {
            event: "daemon.log",
            params: { error: true, log: "lib/main.dart:4:2: Error: Undefined name." },
          },
          {
            event: "app.log",
            params: {
              appId: "app-1",
              error: true,
              log: "lib/widget.dart:9:3: Error: Expected an identifier.",
            },
          },
          {
            event: "app.log",
            params: { appId: "other", error: true, log: "lib/foreign.dart:1:1: Error: Not owned." },
          },
          { event: "app.log", params: { appId: "app-1", log: "ordinary running app output" } },
        ]) + "\n",
      );
    },
  });
  const compilerLines: string[] = [];
  const runner = await startFlutterRunner({
    ...f.input,
    onBuildOutput(output) {
      compilerLines.push(new TextDecoder().decode(output.chunk));
    },
  });
  runner.confirmApplicationIdentity("dev.example.sample");
  await expect(runner.reload("hot-reload", new AbortController().signal)).rejects.toThrow();
  expect(compilerLines).toEqual([
    "lib/main.dart:4:2: Error: Undefined name.\n",
    "lib/widget.dart:9:3: Error: Expected an identifier.\n",
  ]);
  expect(f.observations.runtime).toHaveBeenCalledOnce();
  expect(runner.signal.aborted).toBe(false);
  f.push(f.processes[0]!.stdout, "daemon.log", { log: "outside reload" });
  f.push(f.processes[0]!.stdout, "app.log", {
    appId: "app-1",
    log: "lib/runtime.dart:1:1: Error: Ordinary app log after reload.",
  });
  expect(compilerLines).toHaveLength(2);
  expect(f.observations.runtime).toHaveBeenCalledTimes(2);
  await runner.stop();
});
test("unacknowledged reload remains pending until process and output streams are reaped; late acknowledgement cannot revive it", async () => {
  const f = fixture({ withholdRestartAck: true });
  const runner = await startFlutterRunner(f.input);
  runner.confirmApplicationIdentity("dev.example.sample");
  vi.useFakeTimers();
  let releaseStop!: () => void;
  const process = f.processes[0]!;
  process.stop.mockImplementationOnce(
    () =>
      new Promise<void>((resolve) => {
        releaseStop = resolve;
      }),
  );
  let settled = false;
  const reloading = runner.reload("hot-reload", new AbortController().signal);
  const rejection = expect(reloading).rejects.toThrow("NATIVE_PREVIEW_FAILED");
  void reloading.then(
    () => {
      settled = true;
      return undefined;
    },
    () => {
      settled = true;
    },
  );
  await vi.advanceTimersByTimeAsync(30_001);
  expect(runner.signal.aborted).toBe(true);
  expect(process.stop).toHaveBeenCalledOnce();
  expect(settled).toBe(false);
  const restart = f.commands.find((command) => command.method === "app.restart")!;
  process.stdout.write(
    JSON.stringify([
      { id: restart.id, result: { code: 0 } },
      { event: "app.started", params: { appId: "app-1" } },
    ]) + "\n",
  );
  releaseStop();
  await Promise.resolve();
  await Promise.resolve();
  expect(settled).toBe(false);
  process.stdout.end();
  await Promise.resolve();
  expect(settled).toBe(false);
  process.stderr.end();
  await rejection;
  expect(f.observations.step).not.toHaveBeenCalledWith({ step: "hot-reload", phase: "succeeded" });
  await expect(runner.reload("hot-reload", new AbortController().signal)).rejects.toThrow(
    "NATIVE_SESSION_STALE",
  );
  await runner.stop();
  expect(process.stop).toHaveBeenCalledOnce();
});
test("cancelling an unacknowledged restart reaps the owned compiler before rejection", async () => {
  const f = fixture({ withholdRestartAck: true });
  const runner = await startFlutterRunner(f.input);
  const cancel = new AbortController();
  const reloading = runner.reload("hot-restart", cancel.signal);
  const rejection = expect(reloading).rejects.toThrow();
  cancel.abort();
  await rejection;
  expect(runner.signal.aborted).toBe(true);
  expect(f.processes[0]!.stop).toHaveBeenCalledOnce();
  await runner.stop();
});
