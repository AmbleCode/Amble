// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { DEFAULT_DESKTOP_QUALITY, type DesktopQualityPreference } from "./model";
const fixture = vi.hoisted(() => ({
  hydrated: true,
  byHost: {} as Record<string, DesktopQualityPreference>,
  fallbackByHost: {} as Record<string, DesktopQualityPreference>,
  updates: vi.fn(),
}));
vi.mock("./store", () => ({
  useDesktopQualityPreferencesReady: () => fixture.hydrated,
  useDesktopQualityPreferences: {
    getState: () => ({
      byHost: fixture.byHost,
      fallbackByHost: fixture.fallbackByHost,
      update: fixture.updates,
      fallBack: (hostId: string, preference: DesktopQualityPreference) => {
        const { [hostId]: _checkpoint, ...byHost } = fixture.byHost;
        fixture.byHost = byHost;
        fixture.fallbackByHost = { ...fixture.fallbackByHost, [hostId]: preference };
      },
    }),
  },
}));
import { useDesktopViewerQualityPreferences } from "./use-viewer-preferences";

beforeEach(() => {
  fixture.hydrated = true;
  fixture.byHost = {};
  fixture.fallbackByHost = {};
  fixture.updates
    .mockReset()
    .mockImplementation((hostId: string, preference: DesktopQualityPreference) => {
      fixture.byHost[hostId] = preference;
    });
});
afterEach(() => vi.useRealTimers());

test("two same-host views keep independent live choices while future views seed the saved default", () => {
  const first = renderHook(() => useDesktopViewerQualityPreferences("host"));
  const second = renderHook(() => useDesktopViewerQualityPreferences("host"));
  act(() => first.result.current.update({ videoPreference: "motion", frameRate: 120 }));
  second.rerender();
  expect(first.result.current.preference).toMatchObject({
    videoPreference: "motion",
    frameRate: 120,
  });
  expect(second.result.current.preference).toEqual(DEFAULT_DESKTOP_QUALITY);
  const reopened = renderHook(() => useDesktopViewerQualityPreferences("host"));
  expect(reopened.result.current.preference).toEqual(first.result.current.preference);
  act(() => second.result.current.update({ frameRate: 30 }));
  first.rerender();
  expect(first.result.current.preference.frameRate).toBe(120);
  first.unmount();
  second.unmount();
  reopened.unmount();
});

test("host switches wait for hydration, reject stale updates, and seed only the selected host", () => {
  fixture.hydrated = false;
  fixture.byHost.a = { ...DEFAULT_DESKTOP_QUALITY, frameRate: 30 };
  const view = renderHook(({ hostId }) => useDesktopViewerQualityPreferences(hostId), {
    initialProps: { hostId: "a" },
  });
  const staleUpdate = view.result.current.update;
  expect(view.result.current.ready).toBe(false);
  act(() => view.result.current.update({ frameRate: 60 }));
  expect(fixture.updates).not.toHaveBeenCalled();
  view.rerender({ hostId: "b" });
  expect(view.result.current.ready).toBe(false);
  fixture.byHost.b = { ...DEFAULT_DESKTOP_QUALITY, videoPreference: "motion", frameRate: 120 };
  fixture.hydrated = true;
  view.rerender({ hostId: "b" });
  expect(view.result.current.ready).toBe(true);
  expect(view.result.current.preference).toEqual(fixture.byHost.b);
  act(() => staleUpdate({ frameRate: 60 }));
  expect(fixture.updates).not.toHaveBeenCalled();
  expect(view.result.current.preference.frameRate).toBe(120);
  view.rerender({ hostId: "a" });
  expect(view.result.current.preference.frameRate).toBe(30);
  view.unmount();
});

const screen = { id: "screen", label: "Main screen", width: 3840, height: 2160, refreshHz: 120 };
const quality = {
  maxFrameRate: 120 as const,
  maxBitrateKbps: 50_000,
  dynamic: false as const,
  videoPreferences: ["motion" as const],
};

test("confirmed live bitrate saves the selection without replacing the capture request", () => {
  const view = renderHook(() => useDesktopViewerQualityPreferences("live-bitrate"));
  const independent = renderHook(() => useDesktopViewerQualityPreferences("live-bitrate"));
  const originalRequest = view.result.current.requestPreference;
  act(() => view.result.current.saveLiveBitrate(8_000));
  expect(view.result.current.preference.bitrateKbps).toBe(8_000);
  expect(view.result.current.requestPreference).toBe(originalRequest);
  expect(view.result.current.getCapturePreference().bitrateKbps).toBe(8_000);
  expect(independent.result.current.preference.bitrateKbps).toBeNull();
  act(() => view.result.current.update({ frameRate: 60 }));
  expect(view.result.current.requestPreference).toMatchObject({
    bitrateKbps: 8_000,
    frameRate: 60,
  });
  view.unmount();
  independent.unmount();
});

test("a delayed bitrate acknowledgment cannot change the next computer", () => {
  const view = renderHook(({ hostId }) => useDesktopViewerQualityPreferences(hostId), {
    initialProps: { hostId: "old-bitrate" },
  });
  const acknowledgeOld = view.result.current.saveLiveBitrate;
  view.rerender({ hostId: "new-bitrate" });
  act(() => acknowledgeOld(5_000));
  expect(view.result.current.preference.bitrateKbps).toBeNull();
  expect(fixture.updates).not.toHaveBeenCalled();
  view.unmount();
});

test("first live connection checkpoints peak quality without restarting and never calibrates on reopen", () => {
  vi.useFakeTimers();
  const view = renderHook(() => useDesktopViewerQualityPreferences("first"));
  const request = view.result.current.requestPreference;
  const calibration = view.result.current.beginCalibration(screen, quality, () => true)!;
  expect(fixture.updates).not.toHaveBeenCalled();
  act(() => calibration.start());
  expect(view.result.current.preference).toEqual(calibration.preference);
  expect(view.result.current.requestPreference).toBe(request);
  act(() => vi.advanceTimersByTime(15_000));
  expect(view.result.current.requestPreference).toBe(request);
  view.unmount();
  const reopened = renderHook(() => useDesktopViewerQualityPreferences("first"));
  expect(reopened.result.current.preference).toEqual(calibration.preference);
  expect(reopened.result.current.beginCalibration(screen, quality, () => true)).toBeNull();
  calibration.dispose();
  reopened.unmount();
});

test("sustained pressure keeps a fallback for this run and changes only this view's request", () => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  const view = renderHook(() => useDesktopViewerQualityPreferences("pressure"));
  const independent = renderHook(() => useDesktopViewerQualityPreferences("pressure"));
  const calibration = view.result.current.beginCalibration(screen, quality, () => true)!;
  expect(independent.result.current.beginCalibration(screen, quality, () => true)).toBeNull();
  act(() => calibration.start());
  act(() => {
    for (const measuredAtMs of [6_000, 8_000, 10_000])
      calibration.observe({ measuredAtMs, packetLossPercent: 8, bitrateKbps: 8_000 });
  });
  expect(view.result.current.requestPreference).toMatchObject({
    frameRate: 60,
    bitrateKbps: 6_000,
    resolution: { width: 1920, height: 1080 },
  });
  expect(fixture.byHost.pressure).toBeUndefined();
  expect(fixture.fallbackByHost.pressure).toEqual(view.result.current.preference);
  independent.rerender();
  expect(independent.result.current.preference).toEqual(DEFAULT_DESKTOP_QUALITY);
  const reopened = renderHook(() => useDesktopViewerQualityPreferences("pressure"));
  expect(reopened.result.current.preference).toEqual(view.result.current.preference);
  expect(reopened.result.current.beginCalibration(screen, quality, () => true)).toBeNull();
  calibration.dispose();
  view.unmount();
  independent.unmount();
  reopened.unmount();
});

test("saved defaults, including explicit Auto, and old hosts are never retuned", () => {
  fixture.byHost.saved = { ...DEFAULT_DESKTOP_QUALITY };
  const view = renderHook(() => useDesktopViewerQualityPreferences("saved"));
  expect(view.result.current.beginCalibration(screen, quality, () => true)).toBeNull();
  const old = renderHook(() => useDesktopViewerQualityPreferences("old"));
  expect(old.result.current.beginCalibration(screen, undefined, () => true)).toBeNull();
  expect(fixture.updates).not.toHaveBeenCalled();
  view.unmount();
  old.unmount();
});

test("manual quality wins over a pending calibration, including another same-host view", () => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
  const view = renderHook(() => useDesktopViewerQualityPreferences("manual"));
  const other = renderHook(() => useDesktopViewerQualityPreferences("manual"));
  const calibration = view.result.current.beginCalibration(screen, quality, () => true)!;
  act(() => calibration.start());
  act(() => other.result.current.update({ frameRate: 30 }));
  act(() => vi.advanceTimersByTime(15_000));
  expect(fixture.byHost.manual?.frameRate).toBe(30);
  expect(view.result.current.preference.frameRate).toBe(120);
  calibration.dispose();
  view.unmount();
  other.unmount();
});

test("an aborted pre-live connection releases ownership without marking first use complete", () => {
  const view = renderHook(() => useDesktopViewerQualityPreferences("abort"));
  const calibration = view.result.current.beginCalibration(screen, quality, () => true)!;
  calibration.dispose();
  expect(fixture.byHost.abort).toBeUndefined();
  const retry = view.result.current.beginCalibration(screen, quality, () => true)!;
  expect(retry).not.toBeNull();
  retry.dispose();
  view.unmount();
});

test("a late calibration cannot save into a different host selection or its A-to-B-to-A replacement", () => {
  vi.useFakeTimers();
  const view = renderHook(({ hostId }) => useDesktopViewerQualityPreferences(hostId), {
    initialProps: { hostId: "a" },
  });
  const calibration = view.result.current.beginCalibration(screen, quality, () => true)!;
  view.rerender({ hostId: "b" });
  view.rerender({ hostId: "a" });
  act(() => calibration.start());
  act(() => vi.advanceTimersByTime(15_000));
  expect(fixture.updates).not.toHaveBeenCalled();
  calibration.dispose();
  view.unmount();
});
