import { page } from "vitest/browser";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { UnistylesRuntime } from "react-native-unistyles";
import { expect, it, vi } from "vitest";

vi.mock("./queries", () => ({ useUsageHostReports: () => [] }));
vi.mock("./hosts", () => ({ useUsageHostId: () => null }));
vi.mock("./usage-modal", () => ({ UsageModal: () => null }));

import { UsageSidebarItem, UsageSidebarRoot } from "./sidebar-item";
import type { PinnedUsageSource } from "./pinned";

const percents = [41, 28, 9, 9, 0, 48, 100, 7, 63, 5, 12, 88];
const sources: PinnedUsageSource[] = percents.map((percent, index) => ({
  key: `account-${index}`,
  icon: null,
  hasError: false,
  windows: [
    {
      key: `account-${index}/weekly`,
      label: `Account ${index} ${percent}%`,
      shortLabel: "wk",
      compactLabel: "wk",
      percent,
      percentText: `${percent}%`,
      tone: "default",
    },
  ],
}));

const nextFrames = () =>
  new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done())));

it.each([200, 320])("wraps every account onto aligned lines at %ipx", async (width) => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  UnistylesRuntime.setTheme("dark");
  const container = document.createElement("div");
  container.style.cssText = `width:${width}px;background:#17181a;color:#eee`;
  document.body.append(container);
  const root = createRoot(container);
  try {
    await act(async () =>
      root.render(
        <UsageSidebarRoot>
          <UsageSidebarItem sources={sources} />
        </UsageSidebarRoot>,
      ),
    );
    await act(nextFrames);
    await page.screenshot({ element: container });

    const bounds = container.getBoundingClientRect();
    const cells = Array.from(
      container.querySelectorAll('[data-testid="sidebar-usage-source"]'),
      (cell) => cell.getBoundingClientRect(),
    );
    expect(cells).toHaveLength(sources.length);
    for (const cell of cells) {
      expect(cell.left).toBeGreaterThanOrEqual(bounds.left);
      expect(cell.right).toBeLessThanOrEqual(bounds.right);
      expect(cell.bottom).toBeLessThanOrEqual(bounds.bottom);
    }
    const lines = new Set(cells.map((cell) => Math.round(cell.top)));
    const columns = new Set(cells.map((cell) => Math.round(cell.left)));
    expect(lines.size).toBeGreaterThan(1);
    expect(columns.size).toBe(cells.filter((cell) => cell.top === cells[0].top).length);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
