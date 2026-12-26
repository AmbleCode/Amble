// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { PRIVACY_CURTAIN_POLL_MS, usePrivacyCurtain } from "./use-privacy-curtain";

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

function setup(overrides: Partial<Parameters<typeof usePrivacyCurtain>[0]> = {}) {
  let covered = false;
  const setDesktopPrivacyCurtain = vi.fn(
    async ({ action }: { sessionId: string; action: "engage" | "release" | "status" }) => {
      if (action === "engage") covered = true;
      if (action === "release") covered = false;
      return { requestId: "r", result: { status: "applied" as const, active: covered } };
    },
  );
  const options = {
    client: { setDesktopPrivacyCurtain },
    sessionId: "s",
    offered: true,
    ready: true,
    ...overrides,
  };
  return { options, setDesktopPrivacyCurtain, dismissAtComputer: () => (covered = false) };
}

test("nothing is offered unless the host advertised it and the session holds control", () => {
  for (const overrides of [{ offered: false }, { ready: false }, { sessionId: null }]) {
    const { options } = setup(overrides);
    const view = renderHook(() => usePrivacyCurtain(options));
    expect(view.result.current.offered).toBe(false);
    view.unmount();
  }
});

test("toggling hides and then shows the host screen", async () => {
  const { options, setDesktopPrivacyCurtain } = setup();
  const view = renderHook(() => usePrivacyCurtain(options));
  await act(() => view.result.current.toggle());
  expect(view.result.current.active).toBe(true);
  expect(setDesktopPrivacyCurtain).toHaveBeenLastCalledWith({ sessionId: "s", action: "engage" });
  await act(() => view.result.current.toggle());
  expect(view.result.current.active).toBe(false);
  expect(setDesktopPrivacyCurtain).toHaveBeenLastCalledWith({ sessionId: "s", action: "release" });
  view.unmount();
});

test("a refusal leaves the screen as it was and says it could not hide", async () => {
  const { options, setDesktopPrivacyCurtain } = setup();
  setDesktopPrivacyCurtain.mockResolvedValueOnce({
    requestId: "r",
    result: { status: "denied" as never, code: "STREAM_INPUT_DENIED" } as never,
  });
  const view = renderHook(() => usePrivacyCurtain(options));
  await act(() => view.result.current.toggle());
  expect(view.result.current.active).toBe(false);
  expect(view.result.current.feedback).toBe("couldNotHide");
  view.unmount();
});

test("a dismissal made at the computer is noticed by polling", async () => {
  const { options, dismissAtComputer } = setup();
  const view = renderHook(() => usePrivacyCurtain(options));
  await act(() => view.result.current.toggle());
  dismissAtComputer();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(PRIVACY_CURTAIN_POLL_MS + 100);
  });
  expect(view.result.current.active).toBe(false);
  expect(view.result.current.feedback).toBe("shownAtComputer");
  view.unmount();
});

test("losing control or leaving the view lifts the cover", async () => {
  const { options, setDesktopPrivacyCurtain } = setup();
  const view = renderHook(({ current }) => usePrivacyCurtain(current), {
    initialProps: { current: options },
  });
  await act(() => view.result.current.toggle());
  setDesktopPrivacyCurtain.mockClear();
  view.rerender({ current: { ...options, ready: false } });
  expect(setDesktopPrivacyCurtain).toHaveBeenCalledWith({ sessionId: "s", action: "release" });
  expect(view.result.current.active).toBe(false);

  const second = setup();
  const again = renderHook(() => usePrivacyCurtain(second.options));
  await act(() => again.result.current.toggle());
  second.setDesktopPrivacyCurtain.mockClear();
  again.unmount();
  expect(second.setDesktopPrivacyCurtain).toHaveBeenCalledWith({
    sessionId: "s",
    action: "release",
  });
  view.unmount();
});
