import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { afterEach, expect, test, vi } from "vitest";
import { createEnvironmentCommandRunner, type EnvironmentRunInput } from "./index.js";
import type { ProjectLaunchOptions } from "../../../utils/project-process.js";

const cleanups: Array<() => void> = [];
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});
function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  cleanups.push(resolve);
  return { promise, resolve };
}
function fixture() {
  const controller = new AbortController();
  const launched = deferred();
  const child = Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    exitCode: null as number | null,
    signalCode: null,
    stop: vi.fn<() => Promise<void>>(async () => undefined),
  });
  const launch = vi.fn(
    (_command: string, _args: readonly string[], options: ProjectLaunchOptions) => {
      options.beforeSpawn?.();
      launched.resolve();
      return child;
    },
  );
  const runner = createEnvironmentCommandRunner({ environment: async () => ({}), launch });
  const input: EnvironmentRunInput = {
    command: { file: "fixture-owned-command", args: ["create"], timeoutSeconds: 10 },
    cwd: "fixture-workspace",
    signal: controller.signal,
    beforeSpawn: vi.fn(),
    context: {
      schemaVersion: 1,
      scope: { projectId: "project", workspaceId: "workspace" },
      runtimeId: "runtime",
      operationId: "operation",
      action: "create",
    },
  };
  cleanups.push(() => {
    controller.abort();
    child.emit("close", null);
    child.stdin.destroy();
    child.stdout.destroy();
    child.stderr.destroy();
  });
  return { child, runner, input, launch, controller, launched: launched.promise };
}

test("leader exit requests owned cleanup before helper close and retains output through close", async () => {
  const f = fixture();
  const cleaned = deferred();
  f.child.stop.mockImplementation(() => cleaned.promise);
  const pending = f.runner.run(f.input);
  let finished = false;
  void pending.then(() => {
    finished = true;
    return undefined;
  });
  await f.launched;
  f.child.stdout.write('{"schemaVersion":1,');
  f.child.emit("exit", 0, null);
  expect(f.child.stop).toHaveBeenCalledTimes(1);
  await Promise.resolve();
  expect(finished).toBe(false);
  f.child.stdout.write('"state":"destroyed"}');
  f.child.stdout.end();
  f.child.stderr.end();
  f.child.emit("close", 0, null);
  await Promise.resolve();
  expect(finished).toBe(false); // A closed output channel alone does not confirm tree cleanup.
  cleaned.resolve();
  expect(await pending).toEqual({
    exitCode: 0,
    stdout: '{"schemaVersion":1,"state":"destroyed"}',
    uncertain: false,
  });
});

test("confirmed cleanup still waits for output close instead of returning at leader exit", async () => {
  const f = fixture();
  const pending = f.runner.run(f.input);
  let finished = false;
  void pending.then(() => {
    finished = true;
    return undefined;
  });
  await f.launched;
  f.child.emit("exit", 0, null);
  await Promise.resolve();
  expect(finished).toBe(false);
  f.child.stdout.write("late final result bytes");
  f.child.stdout.end();
  f.child.stderr.end();
  f.child.emit("close", 0, null);
  expect(await pending).toMatchObject({ stdout: "late final result bytes", uncertain: false });
  expect(f.child.stop).toHaveBeenCalledTimes(1);
});

test("failed owned cleanup cannot turn a zero exit into a confirmed result", async () => {
  const f = fixture();
  f.child.stop.mockRejectedValue(new Error("PRIVATE_NATIVE_DIAGNOSTIC"));
  const pending = f.runner.run(f.input);
  await f.launched;
  f.child.stdout.write("PRIVATE_RESULT");
  f.child.emit("exit", 0, null);
  f.child.stdout.end();
  f.child.stderr.end();
  f.child.emit("close", 0, null);
  expect(await pending).toEqual({ exitCode: 0, stdout: "", uncertain: true });
});

test("an asynchronous helper launch failure remains Unknown with no diagnostic output", async () => {
  const f = fixture();
  const pending = f.runner.run(f.input);
  await f.launched;
  f.child.stdout.write("PRIVATE_RESULT");
  f.child.emit("error", new Error("PRIVATE_HELPER_PATH"));
  expect(await pending).toEqual({ exitCode: null, stdout: "", uncertain: true });
  expect(f.child.stop).toHaveBeenCalledTimes(1);
});

test("the owned transport receives exactly one JSON context line and no command environment", async () => {
  const f = fixture();
  let stdin = "";
  f.child.stdin.on("data", (chunk) => {
    stdin += chunk;
  });
  const pending = f.runner.run(f.input);
  await f.launched;
  expect(stdin).toBe(`${JSON.stringify(f.input.context)}\n`);
  f.child.emit("exit", 0, null);
  f.child.emit("close", 0, null);
  await pending;
});

test("revocation while the host environment is loading never dispatches a process", async () => {
  const f = fixture();
  const gate = deferred();
  const runner = createEnvironmentCommandRunner({
    environment: async () => {
      await gate.promise;
      return {};
    },
    launch: f.launch,
  });
  const pending = runner.run(f.input);
  f.controller.abort();
  gate.resolve();
  expect(await pending).toEqual({ exitCode: null, stdout: "", uncertain: true });
  expect(f.launch).not.toHaveBeenCalled();
});

test("a synchronous spawn admission denial does not fall back to an unowned process", async () => {
  const f = fixture();
  f.input.beforeSpawn = () => {
    throw new Error("PRIVATE_ADMISSION_DIAGNOSTIC");
  };
  expect(await f.runner.run(f.input)).toEqual({ exitCode: null, stdout: "", uncertain: true });
  expect(f.launch).toHaveBeenCalledTimes(1);
  expect(f.child.stop).not.toHaveBeenCalled();
});
