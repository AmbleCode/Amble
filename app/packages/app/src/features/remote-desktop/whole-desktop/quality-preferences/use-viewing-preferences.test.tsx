// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { beforeEach, expect, test, vi } from "vitest";
import { DEFAULT_DESKTOP_VIEWING, type DesktopViewingPreference } from "./viewing-model";
const fixture = vi.hoisted(() => ({
  hydrated: true,
  viewingByHost: {} as Record<string, DesktopViewingPreference>,
  updateViewing: vi.fn(),
}));
vi.mock("./store", () => ({
  useDesktopQualityPreferencesReady: () => fixture.hydrated,
  useDesktopQualityPreferences: { getState: () => fixture },
}));
import { useDesktopViewerViewingPreferences } from "./use-viewing-preferences";

beforeEach(() => {
  fixture.hydrated = true;
  fixture.viewingByHost = {};
  fixture.updateViewing.mockReset().mockImplementation((hostId, change) => {
    fixture.viewingByHost[hostId] = {
      ...(fixture.viewingByHost[hostId] ?? DEFAULT_DESKTOP_VIEWING),
      ...change,
    };
  });
});

test("reopening restores choices while two live same-host views remain independent", () => {
  const first = renderHook(() => useDesktopViewerViewingPreferences("host"));
  const second = renderHook(() => useDesktopViewerViewingPreferences("host"));
  const zoom = first.result.current.setZoom;
  act(() => {
    first.result.current.setFit("cover");
    zoom((value) => value + 0.25);
    zoom((value) => value + 0.25);
    first.result.current.setPointerMode("trackpad");
    first.result.current.setTrackpadSensitivity("faster");
    first.result.current.setShowStats(true);
    first.result.current.setShowCompactStats(true);
    first.result.current.setShowKeyboardTools(true);
    first.result.current.setCaptureSystemShortcuts(true);
    first.result.current.setSwapMouseButtons(true);
    first.result.current.setReverseScrolling(true);
  });
  expect(first.result.current.preference).toMatchObject({ fit: "cover", zoom: 1.5 });
  expect(first.result.current.setZoom).toBe(zoom);
  second.rerender();
  expect(second.result.current.preference).toEqual(DEFAULT_DESKTOP_VIEWING);
  act(() => second.result.current.setShowWarnings(false));
  expect(fixture.viewingByHost.host).toMatchObject({
    fit: "cover",
    zoom: 1.5,
    showWarnings: false,
    captureSystemShortcuts: true,
    swapMouseButtons: true,
    reverseScrolling: true,
    sendGamepad: false,
    trackpadSensitivity: "faster",
    showStats: true,
    showCompactStats: true,
    showKeyboardTools: true,
  });
  const reopened = renderHook(() => useDesktopViewerViewingPreferences("host"));
  expect(reopened.result.current.preference).toEqual(fixture.viewingByHost.host);
  first.unmount();
  second.unmount();
  reopened.unmount();
});

test("hydration and host changes fence sensitivity and compact-stat setters without resetting full stats", () => {
  fixture.hydrated = false;
  const view = renderHook(({ hostId }) => useDesktopViewerViewingPreferences(hostId), {
    initialProps: { hostId: "a" },
  });
  act(() => {
    view.result.current.setTrackpadSensitivity("faster");
    view.result.current.setShowCompactStats(true);
    view.result.current.setShowKeyboardTools(true);
  });
  expect(fixture.updateViewing).not.toHaveBeenCalled();
  fixture.viewingByHost.a = {
    ...DEFAULT_DESKTOP_VIEWING,
    trackpadSensitivity: "slower",
    showStats: true,
  };
  fixture.viewingByHost.b = {
    ...DEFAULT_DESKTOP_VIEWING,
    trackpadSensitivity: "faster",
    showCompactStats: true,
  };
  fixture.hydrated = true;
  view.rerender({ hostId: "a" });
  expect(view.result.current.preference).toEqual(fixture.viewingByHost.a);
  const staleSpeed = view.result.current.setTrackpadSensitivity;
  const staleCompact = view.result.current.setShowCompactStats;
  const staleKeyboard = view.result.current.setShowKeyboardTools;
  act(() => {
    staleSpeed((value) => (value === "slower" ? "normal" : "faster"));
    staleCompact((value) => !value);
    staleKeyboard(true);
  });
  expect(view.result.current.setTrackpadSensitivity).toBe(staleSpeed);
  expect(view.result.current.preference).toMatchObject({
    trackpadSensitivity: "normal",
    showCompactStats: true,
    showStats: true,
  });
  fixture.updateViewing.mockClear();
  view.rerender({ hostId: "b" });
  expect(view.result.current.preference).toEqual(fixture.viewingByHost.b);
  act(() => {
    staleSpeed("slower");
    staleCompact(false);
    staleKeyboard(false);
  });
  view.rerender({ hostId: "a" });
  act(() => {
    staleSpeed("faster");
    staleCompact(false);
    staleKeyboard(false);
  });
  expect(fixture.updateViewing).not.toHaveBeenCalled();
  expect(view.result.current.preference).toMatchObject({
    trackpadSensitivity: "normal",
    showCompactStats: true,
    showStats: true,
  });
  view.unmount();
});

test("hydration and host switches fence old setters, including returning to the first host", () => {
  fixture.hydrated = false;
  const view = renderHook(({ hostId }) => useDesktopViewerViewingPreferences(hostId), {
    initialProps: { hostId: "a" },
  });
  const oldSetter = view.result.current.setFit;
  act(() => oldSetter("cover"));
  expect(fixture.updateViewing).not.toHaveBeenCalled();
  fixture.viewingByHost.a = { ...DEFAULT_DESKTOP_VIEWING, zoom: 2 };
  fixture.viewingByHost.b = { ...DEFAULT_DESKTOP_VIEWING, zoom: 3 };
  fixture.hydrated = true;
  view.rerender({ hostId: "a" });
  expect(view.result.current.preference.zoom).toBe(2);
  view.rerender({ hostId: "b" });
  expect(view.result.current.preference.zoom).toBe(3);
  act(() => oldSetter("cover"));
  view.rerender({ hostId: "a" });
  act(() => oldSetter("cover"));
  expect(fixture.updateViewing).not.toHaveBeenCalled();
  expect(view.result.current.preference.fit).toBe("contain");
  view.unmount();
});
