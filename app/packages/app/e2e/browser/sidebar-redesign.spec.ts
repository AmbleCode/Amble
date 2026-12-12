import { test, expect } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { openMobileAgentSidebar } from "../support/helpers/sidebar";
import { FRESH_INSTALL_ROWS, expectSidebarOrder } from "../support/helpers/sidebar-nav-settings";

test.use({ e2eSidebarRows: ["activity", "history"] });

const visible = (page: import("@playwright/test").Page, id: string) =>
  page.locator(`[data-testid="${id}"]:visible`).first();

/**
 * Measure the drawer boundary and retained header controls after the panel settles.
 */
async function expectCompactDrawerFlush(
  page: import("@playwright/test").Page,
  width: number,
): Promise<void> {
  const panel = page.getByTestId("agent-list-panel");
  await expect.poll(async () => (await panel.boundingBox())?.x).toBe(0);
  await expect.poll(async () => (await panel.boundingBox())?.width).toBe(width);
  await expect(page.getByTestId("amble-sidebar-identity")).toHaveCount(0);
  await expect(visible(page, "sidebar-nav-collapse")).toBeInViewport({ ratio: 1 });
  await expect(visible(page, "sidebar-nav-overflow")).toBeInViewport({ ratio: 1 });
}

test("quiet navigation, sidebar toggle and responsive drawer", async ({
  page,
  withWorkspace,
}, testInfo) => {
  test.setTimeout(120_000);
  await withWorkspace({ prefix: "Harbor-kitchen-" });
  await withWorkspace({ prefix: "A-very-long-project-name-that-should-truncate-gracefully-" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoAppShell(page);
  await expect(visible(page, "sidebar-library")).toHaveAttribute("aria-current", "page");
  await expect(visible(page, "sidebar-search")).toBeVisible();
  await expect(page.getByTestId("amble-sidebar-identity")).toHaveCount(0);
  // The default rows plus the two this spec turns on, evenly spaced.
  await expectSidebarOrder(page, [...FRESH_INSTALL_ROWS, "activity", "history"]);
  const rows = page.locator(
    ["search", "global-new-workspace", "library", "schedules", "dots", "activity", "sessions"]
      .map((id) => `[data-testid="sidebar-${id}"]:visible`)
      .join(","),
  );
  const gaps = await rows.evaluateAll((found) =>
    found
      .map((row) => row.getBoundingClientRect())
      .sort((a, b) => a.top - b.top)
      .flatMap((box, index, boxes) => (index ? [box.top - boxes[index - 1].bottom] : [])),
  );
  expect(gaps).toHaveLength(6);
  expect(Math.max(...gaps) - Math.min(...gaps)).toBeLessThan(0.5);
  // Search and collapse share the first row, giving projects the header space.
  // Footer controls remain at the window bottom.
  const collapseBounds = await visible(page, "sidebar-close").boundingBox();
  const searchBounds = await visible(page, "sidebar-search").boundingBox();
  const projectBounds = await visible(page, "sidebar-project-workspace-list-scroll").boundingBox();
  const footerBounds = await visible(page, "sidebar-footer").boundingBox();
  expect(collapseBounds?.y).toBeGreaterThanOrEqual(0);
  expect(collapseBounds?.y).toBeLessThan(36);
  expect(searchBounds?.y).toBeLessThan(20);
  expect(
    searchBounds && collapseBounds
      ? Math.abs(
          searchBounds.y + searchBounds.height / 2 - collapseBounds.y - collapseBounds.height / 2,
        )
      : Infinity,
  ).toBeLessThan(2);
  expect(
    searchBounds && collapseBounds && searchBounds.x + searchBounds.width <= collapseBounds.x,
  ).toBe(true);
  expect(projectBounds?.height).toBeGreaterThan(300);
  expect(footerBounds && footerBounds.y + footerBounds.height).toBeGreaterThan(850);
  await expect(visible(page, "sidebar-sessions")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("desktop.png") });

  await visible(page, "sidebar-sessions").click();
  await expect(page).toHaveURL(/\/sessions$/);
  await expect(visible(page, "sidebar-sessions")).toHaveAttribute("aria-current", "page");
  await visible(page, "sidebar-schedules").click();
  await expect(page).toHaveURL(/\/schedules$/);
  await expect(visible(page, "sidebar-schedules")).toHaveAttribute("aria-current", "page");
  await visible(page, "sidebar-global-new-workspace").click();
  await expect(page).toHaveURL(/\/new/);
  await visible(page, "sidebar-library").click();
  await visible(page, "sidebar-search").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");

  // Collapse on Library and reload: the Library route must preserve the saved panel preference
  // instead of force-opening the desktop agent list on mount.
  await visible(page, "sidebar-close").click();
  await expect(visible(page, "sidebar-search")).toBeHidden();
  await expect(visible(page, "menu-button")).toBeVisible();
  await page.reload();
  await expect(visible(page, "sidebar-search")).toBeHidden();
  await expect(visible(page, "menu-button")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("collapsed.png") });

  // The visible menu toggle is the explicit reopen path while collapsed.
  await visible(page, "menu-button").click();
  await expect(visible(page, "sidebar-search")).toBeVisible();

  // History persistence also holds.
  await visible(page, "sidebar-sessions").click();
  await expect(page).toHaveURL(/\/sessions$/);
  await visible(page, "sidebar-close").click();
  await expect(visible(page, "sidebar-search")).toBeHidden();
  await page.reload();
  await expect(visible(page, "sidebar-search")).toBeHidden();

  // Navigating back to Library keeps it collapsed; the route no longer force-opens the panel.
  await page.goto(new URL("/open-project", page.url()).toString());
  await expect(visible(page, "sidebar-search")).toBeHidden();
  await expect(visible(page, "menu-button")).toBeVisible();

  // Reopen for the rest of the flow.
  await visible(page, "menu-button").click();
  await expect(visible(page, "sidebar-search")).toBeVisible();

  await visible(page, "sidebar-more").click();
  await page.getByTestId("sidebar-account").click();
  await expect(page).toHaveURL(/\/settings\/account$/);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await visible(page, "sidebar-more").click();
  await page.getByTestId("sidebar-marketplace").click();
  await expect(page).toHaveURL(/\/settings\/marketplace$/);
  await page.getByRole("button", { name: "Back", exact: true }).click();
  await visible(page, "sidebar-library").click();
  await visible(page, "sidebar-hosts-trigger").click();
  await expect(page.getByTestId("sidebar-host-add")).toBeVisible();
  const routeBeforeAddHost = page.url();
  await page.getByTestId("sidebar-host-add").click();
  await expect(page.getByTestId("add-host-method-modal")).toBeVisible();
  await expect(page).toHaveURL(routeBeforeAddHost);
  await expect(visible(page, "sidebar-library")).toBeVisible();
  await page.keyboard.press("Escape");
  await visible(page, "sidebar-more").click();
  await page.getByTestId("sidebar-import-session").click();
  await expect(page.getByTestId("import-session-sheet")).toBeVisible();
  await page.keyboard.press("Escape");
  // A reload dismisses any modal sheet without altering saved navigation preferences.
  await page.reload();
  await expect(visible(page, "sidebar-library")).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 600 });
  await page.screenshot({ path: testInfo.outputPath("laptop.png") });
  await expect(visible(page, "sidebar-settings")).toBeInViewport();
  await page.setViewportSize({ width: 768, height: 600 });
  await expect(visible(page, "sidebar-add-project")).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("tablet.png") });
  await page.setViewportSize({ width: 390, height: 844 });
  await openMobileAgentSidebar(page);
  // The compact drawer keeps the workspace list; Search/History/Schedules live behind the
  // header overflow trigger, so reach them there instead of expecting full-height rows.
  await expectCompactDrawerFlush(page, 390);
  await expect(visible(page, "sidebar-settings")).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("mobile.png") });
  await visible(page, "sidebar-nav-overflow").click();
  await expect(page.getByTestId("sidebar-nav-overflow-menu")).toBeVisible();
  await expect(visible(page, "sidebar-search")).toBeVisible();
  await page.getByTestId("sidebar-sessions").click();
  await expect(page).toHaveURL(/\/sessions$/);
  await expect(visible(page, "sidebar-close")).toBeHidden();
});

test("light theme, reduced motion, resizing and a short window", async ({
  page,
  withWorkspace,
}, testInfo) => {
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.addInitScript(() => {
    // Keeps the sidebar rows this spec turns on.
    const settings = JSON.parse(localStorage.getItem("@paseo:app-settings") ?? "{}");
    localStorage.setItem("@paseo:app-settings", JSON.stringify({ ...settings, theme: "light" }));
  });
  const workspace = await withWorkspace({ prefix: "Harbor-kitchen-" });
  await page.setViewportSize({ width: 1280, height: 720 });
  await gotoAppShell(page);
  await expect(visible(page, "sidebar-search")).toBeVisible();
  const row = page.locator(
    `[data-testid^="sidebar-workspace-row-"][data-testid$=":${workspace.workspaceId}"]`,
  );
  await row.click();
  await expect(page).toHaveURL(new RegExp(`/workspace/${workspace.workspaceId}`));
  const handle = page.getByTestId("left-sidebar-resize-handle");
  const before = await handle.boundingBox();
  if (!before) throw new Error("Missing resize handle");
  await page.mouse.move(before.x + before.width / 2, before.y + 180);
  await page.mouse.down();
  await page.mouse.move(before.x + before.width / 2 + 50, before.y + 180, { steps: 12 });
  await page.mouse.up();
  await expect.poll(async () => (await handle.boundingBox())?.x).toBeGreaterThan(before.x + 20);
  await visible(page, "sidebar-sessions").hover();
  await page.screenshot({ path: testInfo.outputPath("light-workspace.png") });
  await page.setViewportSize({ width: 1024, height: 400 });
  await expect(visible(page, "sidebar-settings")).toBeInViewport();
  await expect(visible(page, "sidebar-add-project")).toBeInViewport();
  await row.scrollIntoViewIfNeeded();
  await expect(row).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("short-window.png") });
  await visible(page, "sidebar-close").click();
  await expect(visible(page, "sidebar-search")).toBeHidden();
  await expect(visible(page, "menu-button")).toBeVisible();
  await visible(page, "menu-button").click();
  await expect(visible(page, "sidebar-settings")).toBeVisible();
  // A 640px CSS viewport is 200% zoom on a 1280px window: still wide enough to dock the sidebar.
  await page.setViewportSize({ width: 640, height: 450 });
  await expect(visible(page, "sidebar-close")).toBeInViewport();
  await expect(visible(page, "sidebar-settings")).toBeInViewport();
  await expect(page.getByRole("button", { name: "Open menu" })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("zoom-docked.png") });
  // Below 600 points the sidebar becomes an overlay drawer.
  await page.setViewportSize({ width: 599, height: 450 });
  await openMobileAgentSidebar(page);
  await expectCompactDrawerFlush(page, 599);
  await expect(visible(page, "sidebar-settings")).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("zoom-reflow.png") });
  // The compact drawer folds its own top navigation so the project list keeps the height.
  // The header keeps the fold, and the choice is a saved preference like the other sections.
  const projectsHeaderBefore = await visible(page, "sidebar-view-library").boundingBox();
  await visible(page, "sidebar-nav-collapse").click();
  await expect(visible(page, "sidebar-search")).toBeHidden();
  await expect(visible(page, "sidebar-sessions")).toBeHidden();
  const projectsHeaderAfter = await visible(page, "sidebar-view-library").boundingBox();
  expect(projectsHeaderAfter?.y).toBeLessThan(projectsHeaderBefore?.y ?? 0);
  await expect(visible(page, "sidebar-settings")).toBeInViewport();
  await page.screenshot({ path: testInfo.outputPath("compact-navigation-folded.png") });
  await page.reload();
  await openMobileAgentSidebar(page);
  await expect(visible(page, "sidebar-search")).toBeHidden();
  await visible(page, "sidebar-nav-collapse").click();
  await expect(visible(page, "sidebar-search")).toBeVisible();
  await expect(visible(page, "sidebar-sessions")).toBeVisible();
});
