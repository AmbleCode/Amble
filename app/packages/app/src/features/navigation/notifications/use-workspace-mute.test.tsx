// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useWorkspaceMute } from "./use-workspace-mute";
import { useNotificationPreferences } from "./preferences";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: { getItem: async () => null, setItem: async () => {}, removeItem: async () => {} },
}));
beforeEach(async () => {
  await vi.waitFor(() => expect(useNotificationPreferences.persist.hasHydrated()).toBe(true));
  useNotificationPreferences.setState({ workspaceMutes: {}, mode: "all" });
  vi.useFakeTimers();
  vi.setSystemTime(1000);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

test("mounted UI becomes unmuted at expiry without another store change", () => {
  useNotificationPreferences.getState().muteWorkspace("host", "workspace", 2000);
  const { result } = renderHook(() => useWorkspaceMute("host", "workspace"));
  expect(result.current.muted).toBe(true);
  act(() => vi.advanceTimersByTime(999));
  expect(result.current.muted).toBe(true);
  act(() => vi.advanceTimersByTime(1));
  expect(result.current.muted).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});

test("changing workspace or deadline cancels the old timer and unmount owns cleanup", async () => {
  useNotificationPreferences.getState().muteWorkspace("host", "first", 2000);
  useNotificationPreferences.getState().muteWorkspace("host", "second", 5000);
  const { result, rerender, unmount } = renderHook(({ id }) => useWorkspaceMute("host", id), {
    initialProps: { id: "first" },
  });
  rerender({ id: "second" });
  act(() => vi.advanceTimersByTime(1000));
  expect(result.current.muted).toBe(true);
  await act(async () => {
    useNotificationPreferences.getState().muteWorkspace("host", "second", null);
  });
  expect(vi.getTimerCount()).toBe(0);
  expect(result.current.muted).toBe(true);
  await act(async () => {
    useNotificationPreferences.getState().muteWorkspace("host", "second", 6000);
  });
  expect(vi.getTimerCount()).toBe(1);
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});
