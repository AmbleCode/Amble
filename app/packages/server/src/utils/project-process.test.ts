import { EventEmitter, once } from "node:events";
import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, expect, test, vi } from "vitest";
import {
  quoteArgument,
  stopProjectProcess,
  WindowsProjectProcess,
  type ProjectProcess,
} from "./project-process.js";
import { createTempDirSync, removeTempDirSync } from "../test-utils/temp-dir.js";

test.each([
  ["", '""'],
  ["plain", "plain"],
  ["two words", '"two words"'],
  ['a"b', '"a\\"b"'],
  ["a b\\", '"a b\\\\"'],
  ['a\\"b', '"a\\\\\\"b"'],
])("preserves Windows argument %j", (input, expected) => {
  expect(quoteArgument(input)).toBe(expected);
});

test("quotes a long backslash run without losing its following character", () => {
  const run = "\\".repeat(100_000);
  expect(quoteArgument(`prefix ${run}x`)).toBe(`"prefix ${run}x"`);
  expect(quoteArgument(`${run}"`)).toBe(`"${run}${run}\\""`);
});

const FIXTURE = `
import { writeFileSync } from "node:fs";
import { Socket } from "node:net";
let buffered = "";
let token = null;
const mode = process.argv[2] ?? "ok";
if (mode === "launch-marker") writeFileSync(process.argv[3], "launched");
const send = (message) => process.stdout.write(JSON.stringify(message) + "\\n");
process.stdin.setEncoding("utf8");
process.stdin.on("data", (chunk) => {
  buffered += chunk;
  let index;
  while ((index = buffered.indexOf("\\n")) >= 0) {
    const line = buffered.slice(0, index);
    buffered = buffered.slice(index + 1);
    handle(line);
  }
});
process.stdin.on("end", () => process.exit(0));
function handle(line) {
  let message;
  try { message = JSON.parse(line); } catch { return; }
  if (message.kind === "launch") {
    token = message.token;
    if (message.pipedStdio && mode === "pipe-echo") {
      const input = new Socket({fd:3, readable:true, writable:false});
      const output = new Socket({fd:4, readable:false, writable:true});
      input.on("data", (chunk) => output.write(String(chunk.length) + "\\n"));
      const failed = () => send({v:1, token, event:"failed", operation:"fixture-data-channel", win32:1});
      input.on("error", failed);
      output.on("error", failed);
    }
    if (mode === "wrong-token") {
      send({ v: 1, token: "x".repeat(64), event: "started", pid: 4321, pointerSize: 8 });
      return;
    }
    send({ v: 1, token, event: "started", pid: 4321, pointerSize: 8 });
    if (mode === "exit-without-ack") setTimeout(() => process.exit(0), 20);
    return;
  }
  if (message.kind === "stop") {
    if (mode === "not-empty") return send({ v: 1, token, event: "stopped", empty: false });
    if (mode === "exit-without-ack") return process.exit(0);
    process.stdout.write(JSON.stringify({ v: 1, token, event: "stopped", empty: true }) + "\\n", () =>
      process.exit(0),
    );
  }
}
`;

const workdir = createTempDirSync("project-process-", { cleanup: "manual" });
const fixturePath = join(workdir, "helper-fixture.mjs");
writeFileSync(fixturePath, FIXTURE);
afterAll(() => removeTempDirSync(workdir));

function launch(mode: string, piped = false): WindowsProjectProcess {
  const child = new WindowsProjectProcess(process.execPath, [], {
    cwd: workdir,
    env: {},
    helperPath: process.execPath,
    helperArgs: [fixturePath, mode],
    startupTimeoutMs: 5_000,
    stopTimeoutMs: 1_000,
    ...(piped ? { stdio: "pipe" as const } : {}),
  });
  // Errors are part of the contract; keep a persistent listener so late
  // terminal errors never become uncaught exceptions.
  child.on("error", () => {});
  return child;
}

function captureError(child: ProjectProcess): Promise<Error & { operation?: string }> {
  return once(child, "error").then(([error]) => error as Error & { operation?: string });
}

test("deferred Windows admission denies without a helper and preserves recovery", async () => {
  const marker = join(workdir, "denied-helper-marker.txt");
  const denied = Object.assign(new Error("GIT_TOOLS_REMOTE_PROTECTION_SOURCE_UNAVAILABLE"), {
    code: "GIT_TOOLS_REMOTE_PROTECTION_SOURCE_UNAVAILABLE",
  });
  let current = true;
  queueMicrotask(() => {
    current = false;
  });
  const beforeSpawn = vi.fn(() => {
    if (!current) throw denied;
  });
  const child = new WindowsProjectProcess(process.execPath, [], {
    cwd: workdir,
    env: {},
    helperPath: process.execPath,
    helperArgs: [fixturePath, "launch-marker", marker],
    beforeSpawn,
  });
  expect(beforeSpawn).not.toHaveBeenCalled();
  const error = captureError(child);
  await expect(error).resolves.toBe(denied);
  expect(beforeSpawn).toHaveBeenCalledOnce();
  expect(child.pid).toBeUndefined();
  expect(existsSync(marker)).toBe(false);
  await expect(child.stop()).resolves.toBeUndefined();
  const fresh = launch("ok");
  await once(fresh, "spawn");
  await expect(fresh.stop()).resolves.toBeUndefined();
});

test("announces the owned process and resolves stop only on the authenticated empty-job ack", async () => {
  const child = launch("ok");
  const spawnEvent = once(child, "spawn");
  await spawnEvent;
  expect(child.pid).toBe(4321);
  await expect(child.stop()).resolves.toBeUndefined();
});

test("piped input permits sequential traffic beyond the pending-byte ceiling", async () => {
  const child = launch("pipe-echo", true);
  const error = captureError(child).then((failure) => {
    throw failure;
  });
  void error.catch(() => undefined);
  await once(child, "spawn");
  try {
    for (let index = 0; index < 12; index++) {
      const received = once(child.stdout!, "data");
      child.stdin!.write(Buffer.alloc(8 * 1024, index));
      await Promise.race([received, error]);
    }
    await expect(child.stop()).resolves.toBeUndefined();
  } finally {
    await child.stop().catch(() => undefined);
  }
});

test("pending piped input remains bounded and stop closes its buffered channel", async () => {
  const child = launch("ok", true);
  const inputError = once(child.stdin!, "error");
  // All three writes precede deferred socket startup; no completion can free capacity yet.
  child.stdin!.write(Buffer.alloc(32 * 1024));
  child.stdin!.write(Buffer.alloc(32 * 1024));
  child.stdin!.write(Buffer.alloc(1));
  await expect(inputError).resolves.toMatchObject([{ operation: "project-input-limit" }]);
  await expect(child.stop()).resolves.toBeUndefined();
  expect(child.stdin!.destroyed).toBe(true);
});

test("rejects an unauthenticated helper message as a protocol failure", async () => {
  const child = launch("wrong-token");
  const error = captureError(child);
  await expect(error).resolves.toMatchObject({ operation: "job-control-protocol" });
  await expect(child.stop()).rejects.toBeInstanceOf(Error);
});

test("refuses to treat a non-empty job acknowledgement as cleanup success", async () => {
  const child = launch("not-empty");
  await once(child, "spawn");
  const error = captureError(child);
  await expect(child.stop()).rejects.toBeInstanceOf(Error);
  await expect(error).resolves.toMatchObject({ operation: "job-control-protocol" });
});

test("rejects stop when the helper is lost before acknowledging an empty job", async () => {
  const child = launch("exit-without-ack");
  await once(child, "spawn");
  const error = captureError(child);
  await expect(child.stop()).rejects.toBeInstanceOf(Error);
  await expect(error).resolves.toMatchObject({ operation: "job-helper-lost" });
});

/** Runs the Unix cleanup path on any host, with every signal recorded instead of sent. */
async function stopUnixChild(groupLeftBehind: boolean) {
  const platform = Object.getOwnPropertyDescriptor(process, "platform")!;
  const signals: Array<NodeJS.Signals | number | undefined> = [];
  const kill = vi.spyOn(process, "kill").mockImplementation((pid, signal) => {
    expect(pid).toBe(-999_999);
    signals.push(signal);
    if (!groupLeftBehind) throw Object.assign(new Error("gone"), { code: "ESRCH" });
    return true;
  });
  Object.defineProperty(process, "platform", { ...platform, value: "linux" });
  try {
    await stopProjectProcess({
      pid: 999_999,
      exitCode: 0,
      signalCode: null,
    } as unknown as ProjectProcess);
  } finally {
    Object.defineProperty(process, "platform", platform);
    kill.mockRestore();
  }
  return signals;
}

test("sends no signal and waits for nothing once an exited child's group is empty", async () => {
  await expect(stopUnixChild(false)).resolves.toEqual([0]);
});

test("still ends the processes an exited child left in its group", async () => {
  await expect(stopUnixChild(true)).resolves.toEqual([0, "SIGTERM", "SIGKILL"]);
});

test.skipIf(process.platform !== "win32")(
  "refuses a raw Windows child because it has no retained tree ownership",
  async () => {
    const raw = Object.assign(new EventEmitter(), {
      pid: 999_999,
      exitCode: null,
      signalCode: null,
      stdout: null,
      stderr: null,
    }) as unknown as ProjectProcess;
    // A raw Windows ChildProcess is not a WindowsProjectProcess.
    await expect(stopProjectProcess(raw)).rejects.toMatchObject({
      code: "RUNTIME_PROJECT_CRASHED",
    });
  },
);
