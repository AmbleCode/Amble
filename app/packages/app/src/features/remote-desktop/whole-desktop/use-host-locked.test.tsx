// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useHostLocked } from "./use-host-locked";

afterEach(() => vi.useRealTimers());

function host(answers: (string | undefined)[]) {
  return {
    getDesktopStatus: vi.fn(async () => ({
      requestId: "status",
      availability: {
        available: true,
        protocol: "native" as const,
        reason: null,
        hostScreen: answers.length > 1 ? answers.shift() : answers[0],
      },
    })),
  };
}

test("reports a locked host and recovers once when it unlocks", async () => {
  vi.useFakeTimers();
  const client = host([undefined, "locked", "locked", undefined]);
  const recover = vi.fn();
  const view = renderHook(() => useHostLocked({ client, failed: true, recover }));
  await act(() => vi.advanceTimersByTimeAsync(1_500));
  expect(view.result.current).toBe(true);
  await act(() => vi.advanceTimersByTimeAsync(6_000));
  expect(view.result.current).toBe(false);
  await act(() => vi.advanceTimersByTimeAsync(10_000));
  expect(recover).toHaveBeenCalledOnce();
});

test("stops asking a host that reports no lock, including an older one", async () => {
  vi.useFakeTimers();
  const client = host([undefined]);
  const recover = vi.fn();
  renderHook(() => useHostLocked({ client, failed: true, recover }));
  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(client.getDesktopStatus).toHaveBeenCalledTimes(3);
  expect(recover).not.toHaveBeenCalled();
});
