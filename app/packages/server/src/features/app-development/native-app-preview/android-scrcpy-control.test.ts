import { expect, test, vi } from "vitest";
import { createAndroidScrcpyControl } from "./android-scrcpy-control.js";

const tick = () => new Promise<void>((resolve) => setImmediate(resolve));
function session() {
  return {
    touch: vi.fn(async () => {}),
    paste: vi.fn(async () => {}),
    close: vi.fn(async () => {}),
  };
}

test("touch waits for no connection, and a finger left down is lifted on close", async () => {
  const opened = session();
  const open = vi.fn(async () => opened);
  const control = createAndroidScrcpyControl({ signal: new AbortController().signal, open });
  expect(control.ready()).toBe(false);
  await tick();
  expect(control.ready()).toBe(true);
  await control.touch("down", 3, 4);
  await control.close();
  expect(opened.touch.mock.calls).toEqual([
    ["down", 3, 4],
    ["cancel", 3, 4],
  ]);
  expect(opened.close).toHaveBeenCalledTimes(1);
  expect(open).toHaveBeenCalledTimes(1);
});

test("an unavailable server is not retried at once", async () => {
  let time = 0;
  const open = vi.fn(async () => {
    throw new Error("no server");
  });
  const control = createAndroidScrcpyControl({
    signal: new AbortController().signal,
    open,
    now: () => time,
  });
  await expect(control.paste("é", new AbortController().signal)).rejects.toThrow();
  await tick();
  expect(control.ready()).toBe(false);
  expect(open).toHaveBeenCalledTimes(1);
  time = 31_000;
  control.ready();
  expect(open).toHaveBeenCalledTimes(2);
});
