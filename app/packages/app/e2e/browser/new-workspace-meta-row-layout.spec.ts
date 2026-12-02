// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { getE2EDaemonPort } from "../support/helpers/daemon-port";
import {
  openNewWorkspaceComposer,
  openGlobalNewWorkspaceComposer,
  openStartingRefPicker,
  selectBranchInPicker,
  selectWorkspaceIsolation,
  watchBrowserBranchSuggestions,
} from "../support/helpers/new-workspace";
import { seedWorkspace, type SeededWorkspace } from "../support/helpers/seed-client";
import { getServerId } from "../support/helpers/server-id";
import { seedSavedSettingsHosts } from "../support/helpers/settings";
import { waitForSidebarHydration } from "../support/helpers/workspace-ui";

const LONG_HOST_NAME =
  "development-macbook-pro.local-connected-through-a-very-long-private-hostname";
const LONG_BRANCH_NAME =
  "feat/app/add-amoled-theme-with-a-very-long-pull-request-and-branch-description";
const MANY_BRANCHES = Array.from(
  { length: 12 },
  (_, index) => `feat/branch-${String(index + 1).padStart(2, "0")}`,
);

interface PopoverFrameSample {
  t: number;
  opacity: number;
  top: number;
  left: number;
  width: number;
  height: number;
  rowCount: number;
  mainTop: number | null;
}

function measureControlRightEdges(controls: HTMLElement[]) {
  const measurements: Array<{ label: string | null; right: number }> = [];
  for (const control of controls) {
    const rect = control.getBoundingClientRect();
    measurements.push({ label: control.getAttribute("aria-label"), right: rect.right });
  }
  return measurements;
}

function verticalCenter(box: { y: number; height: number } | null): number {
  expect(box).not.toBeNull();
  return box!.y + box!.height / 2;
}

function bottom(box: { y: number; height: number } | null): number {
  expect(box).not.toBeNull();
  return box!.y + box!.height;
}

async function startPopoverFrameSampler(page: import("@playwright/test").Page): Promise<void> {
  await page.evaluate(() => {
    const win = window as unknown as {
      __popoverFrames?: PopoverFrameSample[];
      __popoverSamplerStop?: () => void;
    };
    const samples: PopoverFrameSample[] = [];
    const start = performance.now();
    let stopped = false;
    let rafId = 0;
    const tick = () => {
      if (stopped) return;
      const el = document.querySelector<HTMLElement>('[data-testid="combobox-desktop-container"]');
      if (el) {
        const style = getComputedStyle(el);
        const opacity = Number.parseFloat(style.opacity || "1");
        const rect = el.getBoundingClientRect();
        const rows = el.querySelectorAll("[data-combobox-option-index]");
        const mainEl = el.querySelector<HTMLElement>(
          '[data-testid="new-workspace-ref-picker-branch-main"]',
        );
        samples.push({
          t: Math.round(performance.now() - start),
          opacity,
          top: Math.round(rect.top),
          left: Math.round(rect.left),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          rowCount: rows.length,
          mainTop: mainEl ? Math.round(mainEl.getBoundingClientRect().top) : null,
        });
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    win.__popoverFrames = samples;
    win.__popoverSamplerStop = () => {
      stopped = true;
      cancelAnimationFrame(rafId);
    };
  });
}

async function stopPopoverFrameSampler(
  page: import("@playwright/test").Page,
): Promise<PopoverFrameSample[]> {
  return page.evaluate(() => {
    const win = window as unknown as {
      __popoverFrames?: PopoverFrameSample[];
      __popoverSamplerStop?: () => void;
    };
    win.__popoverSamplerStop?.();
    return win.__popoverFrames ?? [];
  });
}

test.describe("New workspace metadata row layout", () => {
  let workspace: SeededWorkspace;

  test.beforeEach(async () => {
    workspace = await seedWorkspace({
      repoPrefix: "new-workspace-layout-",
      repo: { branches: [LONG_BRANCH_NAME, ...MANY_BRANCHES] },
    });
  });

  test.afterEach(async () => {
    await workspace?.cleanup();
  });

  for (const theme of ["dark", "light"] as const) {
    test(`Simplified app options stay visible without a disclosure (${theme})`, async ({
      page,
    }) => {
      await page.addInitScript((colorScheme) => {
        const key = "@paseo:app-settings";
        const saved = JSON.parse(localStorage.getItem(key) ?? "{}");
        localStorage.setItem(
          key,
          JSON.stringify({ ...saved, experienceMode: "guided", theme: colorScheme }),
        );
      }, theme);
      await page.setViewportSize({ width: 1440, height: 900 });
      await gotoAppShell(page);
      await waitForSidebarHydration(page);
      await openNewWorkspaceComposer(page, {
        projectKey: workspace.projectKey,
        projectDisplayName: workspace.projectDisplayName,
      });

      const project = page.getByTestId("new-workspace-project-picker-trigger");
      const selector = page.getByTestId("new-workspace-intent-trigger");
      const draft = page.locator("textarea:visible").last();
      await expect(project).toContainText(workspace.projectDisplayName);
      await draft.fill("Keep my app options draft.");

      for (const width of [1440, 390]) {
        await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
        await expect(page.getByText("App options", { exact: true })).toHaveCount(0);
        await expect(page.getByText("Workspace setup", { exact: true })).toHaveCount(0);
        await expect(project).toBeInViewport();
        await expect(selector).toBeInViewport();
        await expect(page.getByTestId("new-workspace-create-empty")).toBeInViewport();
        await expect(page.getByTestId("new-workspace-import-session")).toBeInViewport();
        await expect(async () => {
          const composerBox = await page
            .locator('[data-testid="message-input-root"]:visible')
            .boundingBox();
          const setupBox = await page.getByTestId("new-workspace-setup").boundingBox();
          expect(composerBox).not.toBeNull();
          const setupGap = composerBox!.y - bottom(setupBox);
          expect(setupGap).toBeGreaterThanOrEqual(0);
          expect(setupGap).toBeLessThanOrEqual(8);
          const emptyBox = await page.getByTestId("new-workspace-create-empty").boundingBox();
          expect(emptyBox!.y).toBeGreaterThanOrEqual(bottom(composerBox));
          if (width === 1440) {
            const importBox = await page.getByTestId("new-workspace-import-session").boundingBox();
            expect(importBox!.y).toBeGreaterThanOrEqual(bottom(emptyBox));
          }
        }).toPass();

        await project.click();
        await expect(page.getByPlaceholder("Search projects")).toBeVisible();
        await page.keyboard.press("Escape");
        await selector.click();
        await page.getByTestId("new-workspace-intent-build").click();
        await expect(selector).toContainText("Preview");
        await selector.click();
        await page.getByTestId("new-workspace-intent-chat").click();
        await expect(draft).toHaveValue("Keep my app options draft.");
        await page.screenshot({ path: test.info().outputPath(`simplified-${theme}-${width}.png`) });
      }
    });
  }

  test("project, computer and start selector share the desktop row and remain reachable on compact", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await seedSavedSettingsHosts(page, [
      {
        serverId: getServerId(),
        label: "Main PC",
        endpoint: `127.0.0.1:${getE2EDaemonPort()}`,
      },
      {
        serverId: "srv_e2e_layout_offline",
        label: "Offline host",
        endpoint: "127.0.0.1:9",
      },
    ]);
    await gotoAppShell(page);
    await waitForSidebarHydration(page);
    await openGlobalNewWorkspaceComposer(page);

    const project = page.getByTestId("new-workspace-project-picker-trigger");
    const host = page.getByTestId("host-picker-trigger");
    const selector = page.getByTestId("new-workspace-intent-trigger");
    const draft = page.locator("textarea:visible").last();
    await draft.fill("Keep this unsent setup draft.");

    for (const width of [1440, 1100]) {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.getByTestId("new-workspace-setup")).toContainText("Chat");
      await expect(page.getByText("Workspace setup", { exact: true })).toHaveCount(0);
      await expect(async () => {
        const boxes = await Promise.all([
          project.boundingBox(),
          host.boundingBox(),
          selector.boundingBox(),
        ]);
        const centers = boxes.map(verticalCenter);
        expect(Math.max(...centers) - Math.min(...centers)).toBeLessThanOrEqual(1);
        const composerBox = await page
          .locator('[data-testid="message-input-root"]:visible')
          .boundingBox();
        expect(composerBox).not.toBeNull();
        const rowBottom = Math.max(...boxes.map(bottom));
        expect(composerBox!.y - rowBottom).toBeGreaterThanOrEqual(0);
        expect(composerBox!.y - rowBottom).toBeLessThanOrEqual(8);
      }).toPass();
    }
    await page.screenshot({ path: test.info().outputPath("desktop.png") });

    await selector.click();
    await page.getByTestId("new-workspace-intent-build").click();
    await expect(selector).toContainText("Preview");
    await selector.click();
    await page.getByTestId("new-workspace-intent-chat").click();
    await expect(draft).toHaveValue("Keep this unsent setup draft.");

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId("new-workspace-setup-scroll")).toBeVisible();
    await expect(page.getByTestId("new-workspace-mobile-title")).toBeInViewport();
    await expect(page.getByText("Workspace setup", { exact: true })).toHaveCount(0);
    await expect(project).toBeInViewport();
    await expect(host).toBeInViewport();
    await expect(selector).toBeInViewport();
    const [projectBox, hostBox, selectorBox, composerBox] = await Promise.all([
      project.boundingBox(),
      host.boundingBox(),
      selector.boundingBox(),
      page.locator('[data-testid="message-input-root"]:visible').boundingBox(),
    ]);
    expect(projectBox!.height).toBeGreaterThanOrEqual(44);
    expect(hostBox!.height).toBeGreaterThanOrEqual(44);
    expect(selectorBox!.height).toBeGreaterThanOrEqual(44);
    expect(hostBox!.y - projectBox!.y - projectBox!.height).toBeLessThanOrEqual(8);
    expect(selectorBox!.y - hostBox!.y - hostBox!.height).toBeLessThanOrEqual(8);
    expect(selectorBox!.x).toBe(projectBox!.x);
    expect(composerBox!.y - selectorBox!.y - selectorBox!.height).toBeGreaterThanOrEqual(0);
    expect(composerBox!.y - selectorBox!.y - selectorBox!.height).toBeLessThanOrEqual(8);

    await project.click();
    await expect(page.getByPlaceholder("Search projects")).toBeVisible();
    await page.keyboard.press("Escape");
    await host.click();
    await expect(
      page.getByTestId(`new-workspace-host-picker-option-${getServerId()}`),
    ).toBeVisible();
    await page.keyboard.press("Escape");
    await selector.click();
    await expect(page.getByTestId("new-workspace-intent-build")).toBeInViewport();
    await page.keyboard.press("Escape");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await expect(draft).toHaveValue("Keep this unsent setup draft.");
    await expect(page.getByTestId("new-workspace-import-session")).toBeInViewport();
    await expect(page.getByTestId("new-workspace-create-empty")).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("compact.png") });
  });

  test("long host and branch names stay inside the composer's right rail", async ({ page }) => {
    await page.setViewportSize({ width: 2048, height: 878 });
    await seedSavedSettingsHosts(page, [
      {
        serverId: getServerId(),
        label: LONG_HOST_NAME,
        endpoint: `127.0.0.1:${getE2EDaemonPort()}`,
      },
      {
        serverId: "srv_e2e_layout_offline",
        label: "Offline host",
        endpoint: "127.0.0.1:9",
      },
    ]);

    await gotoAppShell(page);
    await waitForSidebarHydration(page);
    await openNewWorkspaceComposer(page, {
      projectKey: workspace.projectKey,
      projectDisplayName: workspace.projectDisplayName,
    });
    await selectWorkspaceIsolation(page, "worktree");
    await openStartingRefPicker(page);
    await selectBranchInPicker(page, LONG_BRANCH_NAME);

    const composer = page.locator('[data-testid="message-input-root"]:visible');
    const metadataRow = page.getByTestId("new-workspace-setup");
    await expect(composer).toBeVisible();
    await expect(metadataRow).toBeVisible();
    await expect(page.getByTestId("new-workspace-start-suggestions")).toHaveCount(0);
    await expect(
      page.getByRole("button", {
        name: /^(Explore an idea|Plan something new|Ask a question|Find a free starter)$/,
      }),
    ).toHaveCount(0);

    const [composerBox, controlBoxes] = await Promise.all([
      composer.boundingBox(),
      metadataRow.getByRole("button").evaluateAll(measureControlRightEdges),
    ]);
    expect(composerBox).not.toBeNull();
    const composerRightRail = composerBox!.x + composerBox!.width;

    for (const control of controlBoxes) {
      expect(
        control.right,
        `${control.label ?? "Metadata control"} crossed the composer rail`,
      ).toBeLessThanOrEqual(composerRightRail + 1);
    }

    await page.setViewportSize({ width: 320, height: 740 });
    await expect(page.getByTestId("new-workspace-setup-scroll")).toBeVisible();
    const compactControls = await metadataRow
      .getByRole("button")
      .evaluateAll(measureControlRightEdges);
    for (const control of compactControls) {
      expect(control.right, control.label ?? "Compact setup control").toBeLessThanOrEqual(320);
    }
    await openStartingRefPicker(page);
    await selectBranchInPicker(page, LONG_BRANCH_NAME);
    await expect(page.getByTestId("new-workspace-intent-trigger")).toBeInViewport();
  });

  test("starting ref popover holds height and row positions on a cold first open", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const branchWatch = await watchBrowserBranchSuggestions(page, { hold: true });

    await gotoAppShell(page);
    await waitForSidebarHydration(page);
    await openNewWorkspaceComposer(page, {
      projectKey: workspace.projectKey,
      projectDisplayName: workspace.projectDisplayName,
    });
    await selectWorkspaceIsolation(page, "worktree");

    await startPopoverFrameSampler(page);
    await openStartingRefPicker(page);

    const popover = page.getByTestId("combobox-desktop-container");
    await expect(popover).toBeVisible({ timeout: 10_000 });
    await branchWatch.waitForResponse();

    // Give the loading state several frames to paint before releasing the branch list.
    await page.waitForTimeout(120);
    const loadingBox = await popover.boundingBox();
    expect(loadingBox).not.toBeNull();

    branchWatch.release();
    await expect(page.getByTestId("new-workspace-ref-picker-branch-feat/branch-12")).toBeVisible({
      timeout: 10_000,
    });
    await page.waitForTimeout(80);
    const settledBox = await popover.boundingBox();
    expect(settledBox).not.toBeNull();

    const samples = await stopPopoverFrameSampler(page);
    const visibleSamples = samples.filter((s) => s.opacity > 0.9);
    expect(visibleSamples.length).toBeGreaterThan(0);

    const heights = visibleSamples.map((s) => s.height);
    const tops = visibleSamples.map((s) => s.top);
    const mainTops = visibleSamples
      .map((s) => s.mainTop)
      .filter((value): value is number => value !== null);

    expect(
      Math.max(...heights) - Math.min(...heights),
      `popover height shifted across visible frames: ${JSON.stringify(visibleSamples)}`,
    ).toBeLessThanOrEqual(1);
    expect(
      Math.max(...tops) - Math.min(...tops),
      `popover top shifted across visible frames: ${JSON.stringify(visibleSamples)}`,
    ).toBeLessThanOrEqual(1);
    expect(
      mainTops.length > 0 ? Math.max(...mainTops) - Math.min(...mainTops) : 0,
      `main row jumped vertically across visible frames: ${JSON.stringify(visibleSamples)}`,
    ).toBeLessThanOrEqual(1);

    // Switching to Pull requests keeps the same frame height.
    await page.getByTestId("new-workspace-ref-picker-tab-pull-requests").click();
    await page.waitForTimeout(80);
    const prBox = await popover.boundingBox();
    expect(prBox).not.toBeNull();
    expect(Math.abs(prBox!.height - settledBox!.height)).toBeLessThanOrEqual(1);
  });

  test("starting ref popover prefetches branches before the first click and clamps to short viewports", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    const branchWatch = await watchBrowserBranchSuggestions(page, { hold: false });

    await gotoAppShell(page);
    await waitForSidebarHydration(page);
    await openNewWorkspaceComposer(page, {
      projectKey: workspace.projectKey,
      projectDisplayName: workspace.projectDisplayName,
    });
    await selectWorkspaceIsolation(page, "worktree");

    // Branches must prefetch before the user ever clicks the trigger.
    await branchWatch.waitForResponse();
    await page.waitForTimeout(100);

    await startPopoverFrameSampler(page);
    await openStartingRefPicker(page);
    await expect(page.getByTestId("new-workspace-ref-picker-branch-feat/branch-12")).toBeVisible({
      timeout: 10_000,
    });
    await page.waitForTimeout(80);
    const samples = await stopPopoverFrameSampler(page);
    const firstVisible = samples.find((s) => s.opacity > 0.9);
    expect(firstVisible).toBeDefined();
    expect(firstVisible!.rowCount).toBeGreaterThan(5);

    // Close and verify short viewport clamping keeps the popover inside the window.
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1280, height: 500 });
    await openStartingRefPicker(page);
    const popover = page.getByTestId("combobox-desktop-container");
    await expect(popover).toBeVisible({ timeout: 10_000 });
    await page.waitForTimeout(100);
    const shortBox = await popover.boundingBox();
    expect(shortBox).not.toBeNull();
    expect(shortBox!.y + shortBox!.height).toBeLessThanOrEqual(500);
  });
});
