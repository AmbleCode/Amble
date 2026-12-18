// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { Page } from "@playwright/test";
import { test, expect } from "../support/fixtures";
import { runWorkspaceActionFromCommandCenter } from "../support/helpers/command-center-workspace-actions";
import {
  readSharedStylesheetChanges,
  rememberSharedStylesheet,
} from "../support/helpers/shared-stylesheet";

async function waitForResizePaint(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

// Wait on state, not time: unrelated components finishing their own work (a loading row or a
// transient tooltip unmounting) delete their style rules. Measure only once the shared stylesheet
// has stopped changing, so the counts below belong to the drag alone.
async function waitForSharedStylesheetToSettle(page: Page): Promise<void> {
  let previous = "";
  let stableFrames = 0;
  await expect
    .poll(
      async () => {
        const current = await page.evaluate(
          () =>
            new Promise<string>((resolve) => {
              requestAnimationFrame(() => {
                const tag = document.getElementById("unistyles-web");
                const sheet = tag instanceof HTMLStyleElement ? tag.sheet : null;
                let text = "";
                for (const rule of Array.from(sheet?.cssRules ?? [])) text += `${rule.cssText}\n`;
                resolve(text);
              });
            }),
        );
        stableFrames = current === previous ? stableFrames + 1 : 0;
        previous = current;
        return stableFrames;
      },
      { timeout: 15_000, intervals: [50] },
    )
    .toBeGreaterThanOrEqual(20);
}

async function beginResizeMeasurement(page: Page): Promise<void> {
  await page.evaluate(() => globalThis.__PASEO_RESET_RENDER_PROFILE__!());
  await rememberSharedStylesheet(page);
}

async function previewExplorerResize(page: Page, distance: number) {
  const handle = page
    .getByTestId("workspace-explorer-sidebar-resize-handle")
    .getByRole("separator");
  const explorer = page.getByTestId("workspace-explorer-sidebar");
  const bounds = await handle.boundingBox();
  if (!bounds) throw new Error("Explorer resize handle is missing");
  const before = (await explorer.boundingBox())!.width;
  const x = bounds.x + bounds.width / 2;
  const y = bounds.y + 100;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await waitForResizePaint(page);
  await waitForSharedStylesheetToSettle(page);
  await beginResizeMeasurement(page);
  for (let move = 1; move <= 20; move++) {
    await page.mouse.move(x + (distance * move) / 20, y);
    await waitForResizePaint(page);
  }
  const during = (await explorer.boundingBox())!.width;
  const measurement = {
    stylesheetChanges: await readSharedStylesheetChanges(page),
    paneRenders: await page.evaluate(() =>
      Object.entries(globalThis.__PASEO_RENDER_PROFILE_REASONS__ ?? {})
        .filter(([id]) => id.startsWith("SplitPaneView:"))
        .reduce((sum, [, reasons]) => sum + (reasons.render ?? 0), 0),
    ),
  };
  await page.mouse.up();
  await waitForResizePaint(page);
  const after = (await explorer.boundingBox())!.width;
  expect(during).toBeCloseTo(before - distance, 0);
  expect(after).toBeCloseTo(during, 0);
  return { ...measurement, width: after };
}

/**
 * An unrelated component finishing its own work during the drag removes its style rules once.
 * Churn the drag causes comes back every time, so drag back and measure the same drag again.
 */
async function previewQuietResize(page: Page, distance: number) {
  const first = await previewExplorerResize(page, distance);
  if (Object.values(first.stylesheetChanges).every((count) => count === 0)) return first;
  await previewExplorerResize(page, -distance);
  return previewExplorerResize(page, distance);
}

async function expectCleanChangesLoaded(page: Page): Promise<void> {
  await expect(
    page.getByTestId("changes-tree-panel").getByText("No changes to display", { exact: true }),
  ).toBeVisible();
}

async function expectExplorerWidthSurvivesReload(page: Page, width: number): Promise<void> {
  await page.reload();
  const explorer = page.getByTestId("workspace-explorer-sidebar");
  await expect(explorer).toBeVisible();
  await expect.poll(async () => (await explorer.boundingBox())?.width).toBeCloseTo(width, 0);
}

test("Explorer drag previews without rerendering panes or changing the shared stylesheet", async ({
  page,
  withWorkspace,
}) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.addInitScript(() => {
    globalThis.__PASEO_RENDER_PROFILE_ENABLED__ = true;
    // The sidebar's computer stats poll every two seconds and recolor with CPU load, which swaps
    // shared style rules whenever that happens to fall inside the drag.
    localStorage.setItem("@paseo:app-settings", JSON.stringify({ sidebarComputerStats: false }));
  });
  const workspace = await withWorkspace();
  await workspace.navigateTo();
  await runWorkspaceActionFromCommandCenter(page, "Split pane right");
  await runWorkspaceActionFromCommandCenter(page, "Split pane right");
  await page.getByTestId("workspace-explorer-toggle").first().click();
  await expect(page.getByTestId("workspace-explorer-sidebar")).toBeVisible();
  await expectCleanChangesLoaded(page);
  // Verify that direct pane renders are being counted before resetting them.
  expect(
    await page.evaluate(() =>
      Object.keys(globalThis.__PASEO_RENDER_PROFILE_REASONS__ ?? {}).some((id) =>
        id.startsWith("SplitPaneView:"),
      ),
    ),
  ).toBe(true);
  const grown = await previewQuietResize(page, -100);
  const shrunk = await previewQuietResize(page, 50);
  expect(grown.stylesheetChanges).toEqual({ added: 0, removed: 0, edited: 0, rebuilt: 0 });
  expect(grown.paneRenders).toBe(0);
  expect(shrunk.stylesheetChanges).toEqual({ added: 0, removed: 0, edited: 0, rebuilt: 0 });
  expect(shrunk.paneRenders).toBe(0);
  await expectExplorerWidthSurvivesReload(page, shrunk.width);
});
