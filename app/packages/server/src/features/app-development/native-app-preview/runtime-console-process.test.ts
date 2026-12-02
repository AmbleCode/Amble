import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { expect, test, vi } from "vitest";
import { startNativeConsoleProcess } from "./runtime-console-process.js";

function fixture(endOnStop = true) {
  const child = Object.assign(new EventEmitter(), {
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    exitCode: null as number | null,
    signalCode: null,
    stop: vi.fn(async () => {
      if (endOnStop) {
        child.stdout.end();
        child.stderr.end();
      }
    }),
  });
  const output = vi.fn(),
    ended = vi.fn(),
    unavailable = vi.fn(),
    limited = vi.fn();
  const signal = new AbortController();
  const spawn = vi.fn(() => child) as unknown as NonNullable<
    Parameters<typeof startNativeConsoleProcess>[0]["spawn"]
  >;
  return {
    child,
    output,
    ended,
    unavailable,
    limited,
    signal,
    spawn,
    options: {
      executable: "owned-app",
      args: [],
      cwd: process.cwd(),
      env: {},
      signal: signal.signal,
      authorize: () => true,
      output,
      ended,
      unavailable,
      limited,
      spawn,
    },
  };
}

test("console waits for final owned stream data after exit and closes listeners exactly once", async () => {
  const f = fixture(false);
  const source = startNativeConsoleProcess(f.options);
  f.child.emit("exit", 0);
  f.child.stdout.end("final app observation");
  f.child.stderr.end();
  await source.stop();
  expect(f.output).toHaveBeenCalledOnce();
  expect(Buffer.from(f.output.mock.calls[0]![1]).toString()).toBe("final app observation");
  await vi.waitFor(() => expect(f.ended).toHaveBeenCalledOnce());
  expect(f.child.stop).toHaveBeenCalledOnce();
  expect(f.child.stdout.listenerCount("data")).toBe(0);
  expect(f.child.listenerCount("exit")).toBe(0);
});

test("console fences pending identity checks on revocation and bounds accepted chunks", async () => {
  const f = fixture();
  let finish!: (allowed: boolean) => void;
  const verification = new Promise<boolean>((resolve) => {
    finish = resolve;
  });
  const source = startNativeConsoleProcess({ ...f.options, verify: () => verification });
  f.child.stdout.write(Buffer.alloc(65 * 1024));
  expect(f.limited).toHaveBeenCalledOnce();
  f.child.stdout.write("private app output");
  await Promise.resolve();
  f.signal.abort();
  finish(true);
  await source.stop();
  expect(f.output).not.toHaveBeenCalled();
  expect(f.child.stop).toHaveBeenCalledOnce();
});

test("console cleanup failure is retained instead of reporting a successful close", async () => {
  const f = fixture();
  f.child.stop.mockImplementation(async () => {
    f.child.stdout.end();
    f.child.stderr.end();
    throw new Error("owned process cleanup");
  });
  const source = startNativeConsoleProcess(f.options);
  await expect(source.stop()).rejects.toThrow("owned process cleanup");
  expect(f.ended).not.toHaveBeenCalled();
  f.child.stop.mockResolvedValueOnce(undefined);
  await source.stop();
  expect(f.child.stop).toHaveBeenCalledTimes(2);
});
