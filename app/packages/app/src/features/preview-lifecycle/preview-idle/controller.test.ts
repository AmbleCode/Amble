import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createPreviewIdleController, PREVIEW_IDLE_TIMEOUT_MS } from "./controller";
import { isIdlePreviewTab } from "./policy";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(0);
});
afterEach(() => vi.useRealTimers());

function fixture(close = vi.fn<(key: string) => boolean | void>()) {
  const schedule = vi.fn((callback: () => void, delay: number) => {
    const timer = setTimeout(callback, delay);
    return () => clearTimeout(timer);
  });
  return {
    close,
    schedule,
    controller: createPreviewIdleController({ now: Date.now, schedule, close }),
  };
}
const entry = (key: string, identity = key) => ({ key, identity });

it("Never owns no expiry timer and re-enabling uses the last accepted interaction", () => {
  const f = fixture();
  f.controller.sync([{ ...entry("app"), timeoutMs: null }]);
  expect(vi.getTimerCount()).toBe(0);
  vi.advanceTimersByTime(10 * 60_000);
  f.controller.activity("app");
  vi.advanceTimersByTime(60_000);
  f.controller.sync([{ ...entry("app"), timeoutMs: 5 * 60_000 }]);
  vi.advanceTimersByTime(4 * 60_000 - 1);
  expect(f.close).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(f.close).toHaveBeenCalledExactlyOnceWith("app");
  f.controller.dispose();
});

it("changing a running preview duration preserves elapsed idle time and its guest", () => {
  const f = fixture();
  f.controller.sync([{ ...entry("app"), timeoutMs: 10 * 60_000 }]);
  vi.advanceTimersByTime(4 * 60_000);
  f.controller.sync([{ ...entry("app"), timeoutMs: null }]);
  vi.advanceTimersByTime(60_000);
  f.controller.sync([{ ...entry("app"), timeoutMs: 5 * 60_000 }]);
  f.controller.check();
  expect(f.close).toHaveBeenCalledExactlyOnceWith("app");
});

describe("preview idle closure", () => {
  it("stays open past thirty minutes and closes at two hours, once", () => {
    const f = fixture();
    f.controller.sync([entry("preview")]);
    vi.advanceTimersByTime(30 * 60_000);
    expect(f.close).not.toHaveBeenCalled();
    vi.advanceTimersByTime(90 * 60_000 - 1);
    expect(f.close).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(f.close).toHaveBeenCalledExactlyOnceWith("preview");
    vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS);
    expect(f.close).toHaveBeenCalledTimes(1);
  });
  it("extends only the preview receiving input without rescheduling each pointer event", () => {
    const f = fixture();
    f.controller.sync([entry("app"), entry("desktop")]);
    vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS - 60_000);
    f.controller.activity("app");
    f.controller.activity("missing");
    expect(f.schedule).toHaveBeenCalledTimes(2);
    vi.advanceTimersByTime(60_000);
    expect(f.close.mock.calls).toEqual([["desktop"]]);
    vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS - 60_000);
    expect(f.close.mock.calls).toEqual([["desktop"], ["app"]]);
  });
  it("does not reset on layout, polling or status updates", () => {
    const f = fixture();
    f.controller.sync([entry("app")]);
    vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS - 60_000);
    f.controller.sync([entry("app")]);
    vi.advanceTimersByTime(60_000);
    expect(f.close).toHaveBeenCalledExactlyOnceWith("app");
  });
  it("starts a new clock when the tab is reused for another target", () => {
    const f = fixture();
    f.controller.sync([entry("tab", "first.pdf")]);
    vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS - 60_000);
    f.controller.sync([entry("tab", "second.pdf")]);
    vi.advanceTimersByTime(60_000);
    expect(f.close).not.toHaveBeenCalled();
    vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS - 60_000);
    expect(f.close).toHaveBeenCalledExactlyOnceWith("tab");
  });
  it("cancels removed previews and all work on disposal", () => {
    const f = fixture();
    f.controller.sync([entry("app"), entry("desktop")]);
    f.controller.sync([entry("desktop")]);
    f.controller.dispose();
    f.controller.activity("desktop");
    f.controller.sync([entry("new")]);
    f.controller.check();
    vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS);
    expect(f.close).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
  it("keeps modified work and retries after another idle period", () => {
    const f = fixture(vi.fn().mockReturnValueOnce(false));
    f.controller.sync([entry("document")]);
    vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS);
    expect(f.close).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(PREVIEW_IDLE_TIMEOUT_MS);
    expect(f.close).toHaveBeenCalledTimes(2);
  });
  it("checks overdue deadlines after the app resumes without extending them", () => {
    const f = fixture();
    f.controller.sync([entry("desktop")]);
    vi.setSystemTime(PREVIEW_IDLE_TIMEOUT_MS + 1000);
    f.controller.check();
    vi.advanceTimersByTime(0);
    expect(f.close).toHaveBeenCalledExactlyOnceWith("desktop");
  });
  it("does not revive an overdue preview when input arrives before a suspended timer fires", () => {
    const f = fixture();
    f.controller.sync([entry("desktop")]);
    vi.setSystemTime(PREVIEW_IDLE_TIMEOUT_MS + 1000);
    f.controller.activity("desktop");
    expect(f.close).toHaveBeenCalledExactlyOnceWith("desktop");
  });
});

it("covers app/browser, native, desktop and artifact tabs while keeping other work", () => {
  for (const target of [
    { kind: "browser" as const, browserId: "browser" },
    { kind: "native_preview" as const, previewId: "native" },
    { kind: "remote_desktop" as const },
    { kind: "file" as const, path: "report.pdf" },
    { kind: "file" as const, path: "report.csv" },
    {
      kind: "file" as const,
      path: "notes.md",
      artifact: { authority: "upload" as const, fileName: "notes.md", mimeType: "text/markdown" },
    },
  ])
    expect(isIdlePreviewTab({ target })).toBe(true);
  for (const target of [
    { kind: "agent" as const, agentId: "agent" },
    { kind: "terminal" as const, terminalId: "terminal" },
    { kind: "file" as const, path: "app.tsx" },
    { kind: "working_diff" as const },
  ])
    expect(isIdlePreviewTab({ target })).toBe(false);
});
