/** @vitest-environment jsdom */
import React from "react";
import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { PanelVisibilityProvider } from "@/components/settings/panel-visibility";
import { useLendingActivity } from "./use-lending-activity";

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

test("activity polls only while the settings panel is visible and focused", async () => {
  vi.useFakeTimers();
  vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  vi.spyOn(document, "hasFocus").mockReturnValue(true);
  const activity = vi.fn(async () => ({ active: [], history: [] }));
  const client = { activity };
  let visible = true;
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <PanelVisibilityProvider visible={visible}>{children}</PanelVisibilityProvider>
  );
  const view = renderHook(() => useLendingActivity(client, true), { wrapper });
  await act(async () => {
    await Promise.resolve();
  });
  expect(activity).toHaveBeenCalledTimes(1);
  await act(async () => {
    await vi.advanceTimersByTimeAsync(15000);
  });
  expect(activity).toHaveBeenCalledTimes(2);
  visible = false;
  view.rerender();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(30000);
  });
  expect(activity).toHaveBeenCalledTimes(2);
  visible = true;
  view.rerender();
  await act(async () => {
    await Promise.resolve();
  });
  expect(activity).toHaveBeenCalledTimes(3);
  act(() => window.dispatchEvent(new Event("blur")));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(15000);
  });
  expect(activity).toHaveBeenCalledTimes(3);
  view.unmount();
});
