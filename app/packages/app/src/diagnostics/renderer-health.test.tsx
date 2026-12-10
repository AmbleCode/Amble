/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { RendererHealthReporter } from "./renderer-health";
import { SAMPLE_INTERVAL_MS, recordPushEvent } from "./renderer-sampler";

const sample = vi.hoisted(() => vi.fn());
vi.mock("@/desktop/host", () => ({
  getDesktopHost: () => ({ rendererDiagnostics: { sample } }),
}));

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

it("sends the desktop a health sample on the interval and stops when removed", () => {
  vi.useFakeTimers();
  const view = render(<RendererHealthReporter />);
  recordPushEvent("providers_snapshot_update");
  vi.advanceTimersByTime(SAMPLE_INTERVAL_MS);
  expect(sample).toHaveBeenCalledOnce();
  expect(sample.mock.calls[0][0].pushPerSec).toHaveProperty("providers_snapshot_update");
  view.unmount();
  vi.advanceTimersByTime(SAMPLE_INTERVAL_MS);
  expect(sample).toHaveBeenCalledOnce();
});
