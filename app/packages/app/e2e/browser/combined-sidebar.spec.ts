import type { Page } from "@playwright/test";
import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { installLocalDesktopHost } from "../support/helpers/local-desktop-host";
import { openAccountMenu } from "../support/helpers/quick-access";
import { seedWorkspace } from "../support/helpers/seed-client";

// Settings > Sidebar's fresh-install destinations, minus New (its own button) and Projects (the list
// heading). Search is in the sidebar's top row; the others are icons on its bottom row.
const ICONS = ["sidebar-schedules", "sidebar-dots"];
const DESTINATIONS = ["sidebar-search", ...ICONS];
// Signed out, Help and Settings end the row where the bar has the account menu.
const BAR_FOOT = ["sidebar-hosts-trigger", "sidebar-account-menu"];
const SIDEBAR_FOOT = ["sidebar-hosts-trigger", "sidebar-help", "sidebar-settings"];

const shown = (page: Page, testId: string) => page.locator(`[data-testid="${testId}"]:visible`);

async function expectEachOnce(page: Page, testIds: string[]) {
  for (const testId of testIds) await expect(shown(page, testId), testId).toHaveCount(1);
}

test.use({ viewport: { width: 1440, height: 900 } });

test("from 1100pt the sidebar has the destinations on its bottom row and the bar is gone", async ({
  page,
}) => {
  // Without a project the list is the empty state, so give the row a list to sit under.
  const seeded = await seedWorkspace({ repoPrefix: "combined-sidebar-" });
  await gotoAppShell(page);
  await expect(page.getByTestId("quick-access-bar")).toHaveCount(0);
  const row = shown(page, "sidebar-icon-row");
  await expect(row).toBeVisible();
  for (const testId of [...ICONS, ...SIDEBAR_FOOT]) {
    // Icons: each is named for a screen reader.
    await expect(row.getByTestId(testId)).toHaveAccessibleName(/\S/);
  }
  // Nothing appears twice: Projects is the list heading, New and Search head the sidebar.
  await expectEachOnce(page, [
    ...DESTINATIONS,
    "sidebar-library",
    "sidebar-global-new-workspace",
    ...SIDEBAR_FOOT,
  ]);
  await expect(page.getByTestId("sidebar-account-menu")).toHaveCount(0);
  const box = async (testId: string) => (await shown(page, testId).boundingBox())!;
  // Search shares New's line; the icons are under the project list, with Settings at the right end.
  const newBox = await box("sidebar-global-new-workspace");
  const searchBox = await box("sidebar-search");
  expect(searchBox.x).toBeGreaterThanOrEqual(newBox.x + newBox.width);
  const listBox = (await page
    .getByTestId("sidebar-project-list")
    .filter({ visible: true })
    .boundingBox())!;
  const rowBox = await box("sidebar-icon-row");
  expect(rowBox.y).toBeGreaterThanOrEqual(listBox.y);
  const settingsBox = await box("sidebar-settings");
  expect(rowBox.x + rowBox.width - (settingsBox.x + settingsBox.width)).toBeLessThan(1);
  await seeded.cleanup();
});

test("the breakpoint is 1100pt: the bar below it, the sidebar's row from it", async ({ page }) => {
  await gotoAppShell(page);
  for (const [width, merged] of [
    [1099, false],
    [1100, true],
    [900, false],
    [1600, true],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByTestId("quick-access-bar")).toHaveCount(merged ? 0 : 1);
    await expect(shown(page, "sidebar-icon-row")).toHaveCount(merged ? 1 : 0);
    // Every destination is reachable, once, at every width.
    await expectEachOnce(page, [...DESTINATIONS, ...(merged ? SIDEBAR_FOOT : BAR_FOOT)]);
  }
});

test("a collapsed sidebar keeps the bar at every width, and reopening brings the row back", async ({
  page,
}) => {
  await gotoAppShell(page);
  await page.getByTestId("sidebar-close").click();
  await expect(page.getByTestId("quick-access-bar")).toBeVisible();
  await expect(shown(page, "sidebar-icon-row")).toHaveCount(0);
  await expectEachOnce(page, [...DESTINATIONS, ...BAR_FOOT]);
  await page.getByTestId("menu-button").filter({ visible: true }).first().click();
  await expect(page.getByTestId("quick-access-bar")).toHaveCount(0);
  await expect(shown(page, "sidebar-icon-row")).toBeVisible();
});

test("dragging the sidebar past its narrowest folds it into the bar, and back out opens it", async ({
  page,
}) => {
  await gotoAppShell(page);
  const bar = page.getByTestId("quick-access-bar");
  const drag = async (testId: string, toX: number) => {
    const box = (await page.getByTestId(testId).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, 300);
    await page.mouse.down();
    await page.mouse.move(toX, 300, { steps: 16 });
  };
  // A little under the narrowest sidebar (200) is still the sidebar.
  await drag("left-sidebar-resize-handle", 180);
  await expect(page.getByTestId("sidebar-rail-preview")).toHaveCount(0);
  await page.mouse.up();
  await expect(shown(page, "sidebar-icon-row")).toBeVisible();
  await expect(bar).toHaveCount(0);

  await drag("left-sidebar-resize-handle", 100);
  await expect(page.getByTestId("sidebar-rail-preview")).toBeVisible();
  await page.mouse.up();
  await expect(shown(page, "sidebar-icon-row")).toHaveCount(0);
  await expect(bar).toBeVisible();

  await drag("quick-access-expand-handle", 260);
  await page.mouse.up();
  await expect(shown(page, "sidebar-icon-row")).toBeVisible();
  await expect(bar).toHaveCount(0);
});

test("signed out, sign-in is reached through the Settings button", async ({ page }) => {
  await gotoAppShell(page);
  await page.getByTestId("sidebar-settings").click();
  await page
    .getByTestId("settings-sidebar")
    .getByRole("button", { name: "Account", exact: true })
    .click();
  await expect(page).toHaveURL(/\/settings\/account$/);
  await expect(page.getByTestId("account-settings")).toBeVisible();
});

test("signed in, the account ends the row and Settings is in its menu", async ({ page }) => {
  await installLocalDesktopHost(page, "demo");
  await page.addInitScript(() => {
    const host = (window as unknown as { paseoDesktop: Record<string, unknown> }).paseoDesktop;
    host.account = {
      request: async () => ({ phase: "connected", userId: "demo-user", email: "alex@example.com" }),
    };
  });
  await gotoAppShell(page);
  const row = shown(page, "sidebar-icon-row");
  await expect(row.getByTestId("sidebar-account-menu")).toHaveAccessibleName("Account");
  await expect(row.getByTestId("sidebar-settings")).toHaveCount(0);
  await openAccountMenu(page);
  await expect(page.getByTestId("sidebar-settings")).toBeVisible();
  await expect(page.getByTestId("sidebar-help-center")).toBeVisible();
  await expect(page.getByTestId("quick-access-account-identity")).toHaveText("alex@example.com");
});

test("a destination icon opens its page and shows as current", async ({ page }) => {
  await gotoAppShell(page);
  await page.getByTestId("sidebar-schedules").click();
  await expect(page).toHaveURL(/schedules/);
  await expect(page.getByTestId("sidebar-schedules")).toHaveAttribute("aria-current", "page");
});

test("the phone keeps its own navigation and draws neither the bar nor the wide row", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoAppShell(page);
  await expect(page.getByTestId("quick-access-bar")).toHaveCount(0);
  await expect(shown(page, "sidebar-footer")).toHaveCount(0);
});
