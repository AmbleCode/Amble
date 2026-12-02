import { expect, test, vi } from "vitest";
import { createCaptureLease } from "./lease";

function fixture() {
  let allowed = true;
  const operations = {
    admit: () => () => allowed,
    start: vi.fn(async () => {}),
    stop: vi.fn(async () => {}),
    emit: vi.fn(),
    error: vi.fn(),
    interrupted: vi.fn(),
  };
  return {
    operations,
    lease: createCaptureLease(operations),
    deny: () => {
      allowed = false;
    },
  };
}

test("capture is explicit and segments stop at a retired host boundary", async () => {
  const f = fixture();
  expect(f.operations.start).not.toHaveBeenCalled();
  await f.lease.start();
  f.lease.segment("AAAA");
  expect(f.operations.emit).toHaveBeenCalledExactlyOnceWith("AAAA");
  f.deny();
  f.lease.segment("AAAA");
  f.lease.refresh();
  expect(f.operations.interrupted).toHaveBeenCalledOnce();
  expect(f.operations.emit).toHaveBeenCalledTimes(1);
  await f.lease.dispose();
  expect(f.operations.stop).toHaveBeenCalled();
  await expect(f.lease.start()).rejects.toThrow("DICTATION_CAPTURE_UNAVAILABLE");
});

test("disposal waits for pending permission and stops a late microphone start", async () => {
  const f = fixture();
  let release!: () => void;
  f.operations.start.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  const start = f.lease.start();
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  const outcome = expect(start).rejects.toThrow("DICTATION_CAPTURE_UNAVAILABLE");
  const stop = f.lease.dispose();
  release();
  await outcome;
  await stop;
  expect(f.operations.stop).toHaveBeenCalled();
  f.lease.segment("AAAA");
  expect(f.operations.emit).not.toHaveBeenCalled();
});

test("explicit Stop forwards a valid recorder tail; retirement and malformed segments do not", async () => {
  const f = fixture();
  f.operations.stop.mockImplementation(async () => {
    f.lease.segment("AAAA");
  });
  await f.lease.start();
  await f.lease.stop();
  expect(f.operations.emit).toHaveBeenCalledExactlyOnceWith("AAAA");
  await f.lease.start();
  f.lease.segment("private invalid audio");
  expect(f.operations.error).toHaveBeenCalledOnce();
  await f.lease.dispose();
  expect(f.operations.emit).toHaveBeenCalledTimes(1);
});

test("concurrent starts share the guarded retirement result", async () => {
  const f = fixture();
  let release!: () => void;
  f.operations.start.mockImplementation(
    () =>
      new Promise<void>((resolve) => {
        release = resolve;
      }),
  );
  const first = f.lease.start();
  const second = f.lease.start();
  const firstResult = expect(first).rejects.toThrow("DICTATION_CAPTURE_UNAVAILABLE");
  const secondResult = expect(second).rejects.toThrow("DICTATION_CAPTURE_UNAVAILABLE");
  await vi.waitFor(() => expect(release).toBeTypeOf("function"));
  const stopped = f.lease.dispose();
  release();
  await Promise.all([firstResult, secondResult, stopped]);
  expect(f.operations.start).toHaveBeenCalledOnce();
});
