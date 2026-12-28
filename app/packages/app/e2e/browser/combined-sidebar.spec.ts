import type { Page } from "@playwright/test";
import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { installLocalDesktopHost } from "../support/helpers/local-desktop-host";
import { openAccountMenu } from "../support/helpers/quick-access";
import { seedWorkspace } from "../support/helpers/seed-client";

// Settings > Sidebar's fresh-install destinations, minus New (its own row) and Projects (the list heading).
const DESTINATIONS = ["sidebar-search", "sidebar-schedules", "sidebar-dots"];
// Signed out, Settings and Help stand where the bar has the account menu.
const BAR_FOOT = ["sidebar-hosts-trigger", "sidebar-account-menu"];
const SIDEBAR_FOOT = ["sidebar-hosts-trigger", "sidebar-settings", "sidebar-help"];

const shown = (page: Page, testId: string) => page.locator(`[data-testid="${testId}"]:visible`);

async function expectEachOnce(page: Page, testIds: string[]) {
  for (const testId of testIds) await expect(shown(page, testId), testId).toHaveCount(1);
}

test.use({ viewport: { width: 1440, height: 900 } });

test("from 1100pt the sidebar lists the destinations and the icon bar is gone", async ({
  page,
}) => {
  // Without a project the list is the empty state, so give the rows a list to sit above.
  const seeded = await seedWorkspace({ repoPrefix: "combined-sidebar-" });
  await gotoAppShell(page);
  await expect(page.getByTestId("quick-access-bar")).toHaveCount(0);
  const rows = page.getByTestId("sidebar-destination-rows");
  await expect(rows).toBeVisible();
  for (const testId of DESTINATIONS) {
    // Labelled rows: the visible text is the destination's name, not just an icon.
    await expect(rows.getByTestId(testId)).toContainText(/\S/);
  }
  // Nothing appears twice: Projects is the list heading, New is its own row, the foot is one line.
  await expectEachOnce(page, [
    ...DESTINATIONS,
    "sidebar-library",
    "sidebar-global-new-workspace",
    ...SIDEBAR_FOOT,
  ]);
  await expect(page.getByTestId("sidebar-account-menu")).toHaveCount(0);
  await expect(page.getByTestId("sidebar-settings")).toHaveText("Settings");
  await expect(page.getByTestId("sidebar-account-footer")).toBeVisible();
  // The rows sit above the project list, the account below it.
  const rowsBox = (await rows.boundingBox())!;
  const listBox = (await page
    .getByTestId("sidebar-project-list")
    .filter({ visible: true })
    .boundingBox())!;
  const footBox = (await page.getByTestId("sidebar-account-footer").boundingBox())!;
  expect(rowsBox.y + rowsBox.height).toBeLessThanOrEqual(listBox.y + 1);
  expect(footBox.y).toBeGreaterThanOrEqual(listBox.y);
  await seeded.cleanup();
});

test("the breakpoint is 1100pt: the bar below it, the labelled rows from it", async ({ page }) => {
  await gotoAppShell(page);
  for (const [width, merged] of [
    [1099, false],
    [1100, true],
    [900, false],
    [1600, true],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.getByTestId("quick-access-bar")).toHaveCount(merged ? 0 : 1);
    await expect(page.getByTestId("sidebar-destination-rows")).toHaveCount(merged ? 1 : 0);
    // Every destination is reachable, once, at every width.
    await expectEachOnce(page, [...DESTINATIONS, ...(merged ? SIDEBAR_FOOT : BAR_FOOT)]);
  }
});

test("a collapsed sidebar keeps the bar at every width, and reopening lists the rows again", async ({
  page,
}) => {
  await gotoAppShell(page);
  await page.getByTestId("sidebar-close").click();
  await expect(page.getByTestId("quick-access-bar")).toBeVisible();
  await expect(page.getByTestId("sidebar-destination-rows")).toHaveCount(0);
  await expectEachOnce(page, [...DESTINATIONS, ...BAR_FOOT]);
  await page.getByTestId("menu-button").filter({ visible: true }).first().click();
  await expect(page.getByTestId("quick-access-bar")).toHaveCount(0);
  await expect(page.getByTestId("sidebar-destination-rows")).toBeVisible();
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

test("signed in, the foot keeps the account, and Settings is in its menu", async ({ page }) => {
  await installLocalDesktopHost(page, "demo");
  await page.addInitScript(() => {
    const host = (window as unknown as { paseoDesktop: Record<string, unknown> }).paseoDesktop;
    host.account = {
      request: async () => ({ phase: "connected", userId: "demo-user", email: "alex@example.com" }),
    };
  });
  await gotoAppShell(page);
  await expect(page.getByTestId("sidebar-account-name")).toHaveText("alex@example.com");
  await expect(page.getByTestId("sidebar-settings")).toHaveCount(0);
  await openAccountMenu(page);
  await expect(page.getByTestId("sidebar-settings")).toBeVisible();
});

test("a destination row opens its page and shows as current", async ({ page }) => {
  await gotoAppShell(page);
  await page.getByTestId("sidebar-schedules").click();
  await expect(page).toHaveURL(/schedules/);
  await expect(page.getByTestId("sidebar-schedules")).toHaveAttribute("aria-current", "page");
});

test("the phone keeps its own navigation and draws neither the bar nor the rows", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoAppShell(page);
  await expect(page.getByTestId("quick-access-bar")).toHaveCount(0);
  await expect(page.getByTestId("sidebar-destination-rows")).toHaveCount(0);
});
