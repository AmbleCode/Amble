import React, { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { Text } from "react-native";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { HeartbeatSummary } from "./heartbeat-summary";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const NOW = new Date("2026-11-29T10:00:00.000Z");
const IN_4M_12S = "2026-11-29T10:04:12.000Z";

let root: Root;
let host: HTMLDivElement;

beforeEach(async () => {
  vi.stubGlobal("React", React);
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"], now: NOW });
  await i18n.changeLanguage("en");
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderSummary(
  item: { nextRunAt?: string; runInProgress?: boolean },
  title = "Status check",
): HTMLElement {
  act(() =>
    root.render(
      <HeartbeatSummary testID="heartbeat-summary" item={item} title={title}>
        <Text>12m</Text>
      </HeartbeatSummary>,
    ),
  );
  const element = host.querySelector('[data-testid="heartbeat-summary"]');
  if (!(element instanceof HTMLElement)) throw new Error("heartbeat summary did not render");
  return element;
}

describe("heartbeat background-work row", () => {
  it("reads name · time until next run · elapsed, and counts down live", () => {
    const row = renderSummary({ nextRunAt: IN_4M_12S });
    expect(row.textContent).toBe("Status check · next in 4m 12s · 12m");
    act(() => vi.advanceTimersByTime(1000));
    expect(row.textContent).toBe("Status check · next in 4m 11s · 12m");
  });

  it("says when the run is due and when it is underway", () => {
    expect(renderSummary({ nextRunAt: NOW.toISOString() }).textContent).toBe(
      "Status check · due now · 12m",
    );
    expect(renderSummary({ nextRunAt: IN_4M_12S, runInProgress: true }).textContent).toBe(
      "Status check · running now · 12m",
    );
  });

  it("shows only name and elapsed for a host that sends no next run time", () => {
    expect(renderSummary({}).textContent).toBe("Status check · 12m");
  });

  it.each([390, 1024])("wraps a long name without overflowing a %ipx window", async (width) => {
    await page.viewport(width, 844);
    host.style.width = `${Math.min(width, 420) - 32}px`;
    host.style.padding = "16px";
    const row = renderSummary(
      { nextRunAt: IN_4M_12S },
      "Check the nightly release build and summarise anything that failed",
    );
    expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth);
    expect(row.getBoundingClientRect().right).toBeLessThanOrEqual(
      host.getBoundingClientRect().right,
    );
    await page.screenshot({
      path: `../../../../../../../output/heartbeat-next-run/heartbeat-row-${width}.png`,
      element: host,
    });
  });
});
