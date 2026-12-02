import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";
import { NativeImageWorker } from "./worker-process.js";

const mocks = vi.hoisted(() => ({ access: vi.fn(), spawn: vi.fn() }));
vi.mock("node:fs/promises", () => ({ access: mocks.access }));
vi.mock("node:child_process", () => ({ spawn: mocks.spawn }));
const platform = Object.getOwnPropertyDescriptor(process, "platform")!;
const arch = Object.getOwnPropertyDescriptor(process, "arch")!;

function child() {
  return Object.assign(new EventEmitter(), {
    stdin: new PassThrough(),
    stdout: new PassThrough(),
    stderr: new PassThrough(),
    kill: vi.fn(),
  });
}
const signal = () => new AbortController().signal;
beforeEach(() => {
  vi.useFakeTimers();
  mocks.access.mockReset().mockResolvedValue(undefined);
  mocks.spawn.mockReset();
  Object.defineProperty(process, "platform", { value: "win32" });
  Object.defineProperty(process, "arch", { value: "x64" });
});
afterEach(() => {
  Object.defineProperty(process, "platform", platform);
  Object.defineProperty(process, "arch", arch);
  vi.useRealTimers();
});

test("missing helper or worker is distinct from inaccessible checker files", async () => {
  for (const code of ["ENOENT", "EACCES"]) {
    mocks.access.mockRejectedValueOnce(Object.assign(new Error("private path"), { code }));
    await expect(new NativeImageWorker().validate([], signal())).rejects.toMatchObject({
      code:
        code === "ENOENT" ? "IMAGE_ATTACHMENT_CHECKER_MISSING" : "IMAGE_ATTACHMENT_CHECKER_FAILED",
    });
  }
  expect(mocks.spawn).not.toHaveBeenCalled();
});

test("unsupported platform has its own code without launching a checker", async () => {
  Object.defineProperty(process, "platform", { value: "linux" });
  await expect(new NativeImageWorker().validate([], signal())).rejects.toMatchObject({
    code: "IMAGE_ATTACHMENT_VALIDATION_UNSUPPORTED",
  });
  expect(mocks.access).not.toHaveBeenCalled();
  expect(mocks.spawn).not.toHaveBeenCalled();
});

test("synchronous spawn failure reports a broken checker and clears watchdogs", async () => {
  mocks.spawn.mockImplementation(() => {
    throw new Error("launch failed");
  });
  await expect(new NativeImageWorker().validate([], signal())).rejects.toMatchObject({
    code: "IMAGE_ATTACHMENT_CHECKER_FAILED",
  });
  expect(vi.getTimerCount()).toBe(0);
});

test.each(["error", "invalid-output", "unavailable"])(
  "checker %s reports failure",
  async (kind) => {
    const processChild = child();
    mocks.spawn.mockReturnValue(processChild);
    const pending = new NativeImageWorker().validate([], signal());
    const rejected = expect(pending).rejects.toMatchObject({
      code: "IMAGE_ATTACHMENT_CHECKER_FAILED",
    });
    await vi.waitFor(() => expect(mocks.spawn).toHaveBeenCalledOnce());
    if (kind === "error") processChild.emit("error", new Error("launch failed"));
    else
      processChild.stdout.write(kind === "unavailable" ? '{"status":"unavailable"}' : "unexpected");
    processChild.emit("close", 1);
    await rejected;
    expect(vi.getTimerCount()).toBe(0);
  },
);

test("concurrent native requests own separate processes and cancellation", async () => {
  const firstChild = child();
  const secondChild = child();
  mocks.spawn.mockReturnValueOnce(firstChild).mockReturnValueOnce(secondChild);
  const worker = new NativeImageWorker();
  const controller = new AbortController();
  const first = worker.validate([], controller.signal);
  const rejected = expect(first).rejects.toMatchObject({
    code: "IMAGE_ATTACHMENT_VALIDATION_CANCELED",
  });
  const second = worker.validate([], signal());
  await vi.waitFor(() => expect(mocks.spawn).toHaveBeenCalledTimes(2));
  controller.abort();
  expect(firstChild.stdin.destroyed).toBe(true);
  expect(secondChild.stdin.destroyed).toBe(false);
  firstChild.emit("close", 1);
  secondChild.stdout.write('{"status":"valid"}');
  secondChild.emit("close", 0);
  await rejected;
  await expect(second).resolves.toBeUndefined();
  expect(vi.getTimerCount()).toBe(0);
});

test("unconfirmed teardown fails closed without reporting a busy host", async () => {
  const processChild = child();
  mocks.spawn.mockReturnValue(processChild);
  const worker = new NativeImageWorker();
  const pending = worker.validate([], signal());
  const rejected = expect(pending).rejects.toMatchObject({
    code: "IMAGE_ATTACHMENT_CHECKER_FAILED",
  });
  await vi.waitFor(() => expect(mocks.spawn).toHaveBeenCalledOnce());
  await vi.advanceTimersByTimeAsync(21000);
  await rejected;
  expect(processChild.kill).toHaveBeenCalledOnce();
  await expect(worker.validate([], signal())).rejects.toMatchObject({
    code: "IMAGE_ATTACHMENT_CHECKER_FAILED",
  });
  expect(mocks.spawn).toHaveBeenCalledOnce();
  processChild.emit("close", 1);
  const retryChild = child();
  mocks.spawn.mockReturnValueOnce(retryChild);
  const retry = worker.validate([], signal());
  await vi.waitFor(() => expect(mocks.spawn).toHaveBeenCalledTimes(2));
  retryChild.stdout.write('{"status":"valid"}');
  retryChild.emit("close", 0);
  await expect(retry).resolves.toBeUndefined();
});

test("confirmed exit with delayed pipe close never latches the host unavailable", async () => {
  const processChild = child();
  const retryChild = child();
  mocks.spawn.mockReturnValueOnce(processChild).mockReturnValueOnce(retryChild);
  const worker = new NativeImageWorker();
  const pending = worker.validate([], signal());
  const rejected = expect(pending).rejects.toMatchObject({
    code: "IMAGE_ATTACHMENT_CHECKER_FAILED",
  });
  await vi.waitFor(() => expect(mocks.spawn).toHaveBeenCalledOnce());
  processChild.emit("exit", 0);
  await vi.advanceTimersByTimeAsync(21000);
  await rejected;
  expect(processChild.kill).not.toHaveBeenCalled();
  expect(processChild.stdout.destroyed).toBe(true);
  expect(processChild.stderr.destroyed).toBe(true);
  const retry = worker.validate([], signal());
  await vi.waitFor(() => expect(mocks.spawn).toHaveBeenCalledTimes(2));
  retryChild.stdout.write('{"status":"valid"}');
  retryChild.emit("close", 0);
  await expect(retry).resolves.toBeUndefined();
  processChild.emit("close", 0);
  expect(vi.getTimerCount()).toBe(0);
});

test("late exits clear only their own pending teardown among concurrent failures", async () => {
  const firstChild = child();
  const secondChild = child();
  const retryChild = child();
  mocks.spawn
    .mockReturnValueOnce(firstChild)
    .mockReturnValueOnce(secondChild)
    .mockReturnValueOnce(retryChild);
  const worker = new NativeImageWorker();
  const first = worker.validate([], signal());
  const second = worker.validate([], signal());
  const firstRejected = expect(first).rejects.toMatchObject({
    code: "IMAGE_ATTACHMENT_CHECKER_FAILED",
  });
  const secondRejected = expect(second).rejects.toMatchObject({
    code: "IMAGE_ATTACHMENT_CHECKER_FAILED",
  });
  await vi.waitFor(() => expect(mocks.spawn).toHaveBeenCalledTimes(2));
  await vi.advanceTimersByTimeAsync(21000);
  await Promise.all([firstRejected, secondRejected]);
  secondChild.emit("exit", 1);
  await expect(worker.validate([], signal())).rejects.toMatchObject({
    code: "IMAGE_ATTACHMENT_CHECKER_FAILED",
  });
  secondChild.emit("close", 1);
  await expect(worker.validate([], signal())).rejects.toMatchObject({
    code: "IMAGE_ATTACHMENT_CHECKER_FAILED",
  });
  expect(mocks.spawn).toHaveBeenCalledTimes(2);
  firstChild.emit("exit", 1);
  const retry = worker.validate([], signal());
  await vi.waitFor(() => expect(mocks.spawn).toHaveBeenCalledTimes(3));
  retryChild.stdout.write('{"status":"valid"}');
  retryChild.emit("close", 0);
  await expect(retry).resolves.toBeUndefined();
  firstChild.emit("close", 1);
  expect(vi.getTimerCount()).toBe(0);
});
