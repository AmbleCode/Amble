// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { expect, test, vi } from "vitest";
import { useDesktopBitrateControl } from "./use-live-bitrate";

const applied = (value = 8_000) => ({
  requestId: "request",
  result: { status: "applied" as const, maxBitrateKbps: value, effectiveMaxBitrateKbps: value },
});
function setup(supported = true) {
  const updateDesktopBitrate = vi.fn(async () => applied());
  const options = {
    scope: {},
    client: { updateDesktopBitrate },
    sessionId: "original",
    supported,
    allowed: true,
    ready: true,
    onReconnect: vi.fn(),
    onApplied: vi.fn(),
  };
  return { options, updateDesktopBitrate };
}

test("new hosts save only a confirmed update while old hosts use the existing reconnect owner", async () => {
  for (const supported of [true, false]) {
    const { options, updateDesktopBitrate } = setup(supported);
    const view = renderHook(() => useDesktopBitrateControl(options));
    await act(() => view.result.current.select(8_000));
    expect(updateDesktopBitrate).toHaveBeenCalledTimes(supported ? 1 : 0);
    expect(options.onApplied).toHaveBeenCalledTimes(supported ? 1 : 0);
    expect(options.onReconnect).toHaveBeenCalledTimes(supported ? 0 : 1);
    view.unmount();
  }
});

test("late acknowledgment and old callbacks cannot change a replacement screen", async () => {
  const { options, updateDesktopBitrate } = setup();
  let resolve!: (value: ReturnType<typeof applied>) => void;
  updateDesktopBitrate.mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const view = renderHook(({ current }) => useDesktopBitrateControl(current), {
    initialProps: { current: options },
  });
  const oldSelect = view.result.current.select;
  let task!: Promise<void>;
  act(() => {
    task = oldSelect(8_000);
  });
  view.rerender({ current: { ...options, scope: {}, sessionId: "replacement" } });
  await act(async () => {
    resolve(applied());
    await task;
    await oldSelect(5_000);
  });
  expect(options.onApplied).not.toHaveBeenCalled();
  expect(options.onReconnect).not.toHaveBeenCalled();
  expect(updateDesktopBitrate).toHaveBeenCalledTimes(1);
  expect(view.result.current.feedback).toBe("");
  view.unmount();
});

test("lost completion keeps the saved choice and does not retry or reopen", async () => {
  const { options, updateDesktopBitrate } = setup();
  updateDesktopBitrate.mockRejectedValue(new Error("STREAM_UNAVAILABLE"));
  const view = renderHook(() => useDesktopBitrateControl(options));
  await act(() => view.result.current.select(8_000));
  expect(options.onApplied).not.toHaveBeenCalled();
  expect(options.onReconnect).not.toHaveBeenCalled();
  expect(updateDesktopBitrate).toHaveBeenCalledTimes(1);
  expect(view.result.current.feedback).toContain("could not be confirmed");
  expect(view.result.current.pending).toBe(false);
  view.unmount();
});

test("inactive viewers cannot issue live updates or old-host reconnects", async () => {
  for (const supported of [true, false]) {
    const { options, updateDesktopBitrate } = setup(supported);
    options.allowed = false;
    const view = renderHook(() => useDesktopBitrateControl(options));
    await act(() => view.result.current.select(8_000));
    expect(updateDesktopBitrate).not.toHaveBeenCalled();
    expect(options.onReconnect).not.toHaveBeenCalled();
    view.unmount();
  }
});

test("legacy quality can change during connection startup while a supported live update waits for media", async () => {
  for (const supported of [true, false]) {
    const { options, updateDesktopBitrate } = setup(supported);
    options.ready = false;
    const view = renderHook(() => useDesktopBitrateControl(options));
    await act(() => view.result.current.select(8_000));
    expect(updateDesktopBitrate).not.toHaveBeenCalled();
    expect(options.onReconnect).toHaveBeenCalledTimes(supported ? 0 : 1);
    view.unmount();
  }
});
