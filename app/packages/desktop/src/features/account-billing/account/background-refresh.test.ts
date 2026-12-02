import { afterEach, expect, test, vi } from "vitest";
import { startAccountBackgroundRefresh } from "./background-refresh.js";

afterEach(() => vi.useRealTimers());

test("unexpected errors do not create a rapid retry loop", async () => {
  vi.useFakeTimers();
  const refresh = vi.fn(async () => {
    throw new Error("unavailable");
  });
  const background = startAccountBackgroundRefresh({ refresh, nextDelayMs: () => 0 });
  await vi.advanceTimersByTimeAsync(59_999);
  expect(refresh).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  expect(refresh).toHaveBeenCalledTimes(2);
  background.close();
});

test("slow work completes before another background refresh is scheduled", async () => {
  vi.useFakeTimers();
  let finish!: () => void;
  const refresh = vi.fn(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
  );
  const background = startAccountBackgroundRefresh({ refresh, nextDelayMs: () => 300_000 });
  await vi.advanceTimersByTimeAsync(900_000);
  background.reschedule();
  expect(refresh).toHaveBeenCalledOnce();
  finish();
  await vi.advanceTimersByTimeAsync(299_999);
  expect(refresh).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  expect(refresh).toHaveBeenCalledTimes(2);
  background.close();
  finish();
  await vi.advanceTimersByTimeAsync(900_000);
  expect(refresh).toHaveBeenCalledTimes(2);
});

test("account actions replace the idle deadline and close cancels future work", async () => {
  vi.useFakeTimers();
  let delay = 300_000;
  const refresh = vi.fn(async () => {});
  const background = startAccountBackgroundRefresh({ refresh, nextDelayMs: () => delay });
  await vi.advanceTimersByTimeAsync(0);
  delay = 45_000;
  background.reschedule();
  await vi.advanceTimersByTimeAsync(45_000);
  expect(refresh).toHaveBeenCalledTimes(2);
  background.close();
  await vi.advanceTimersByTimeAsync(300_000);
  expect(refresh).toHaveBeenCalledTimes(2);
});
