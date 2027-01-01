import type { Page } from "@playwright/test";
import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { openCompactSidebar } from "../support/helpers/usage-sidebar-item";
import {
  FRESH_INSTALL_ROWS,
  openSidebarNavSettings,
} from "../support/helpers/sidebar-nav-settings";
import { sidebarTooltipResources } from "../../src/i18n/resources/sidebar-tooltips";
import { openAccountMenu } from "../support/helpers/quick-access";
import { seedWorkspace } from "../support/helpers/seed-client";

async function expectPurposes(page: Page, url: string, purposes: [string, string][]) {
  for (const [testID, description] of purposes) {
    await page.locator(`[data-testid="${testID}"]:visible`).first().hover();
    await expect(
      page.getByTestId(`${testID}-tooltip`).getByText(description, { exact: true }),
    ).toBeVisible();
    await expect(page).toHaveURL(url);
  }
}

for (const experienceMode of ["developer"] as const) {
  for (const theme of ["dark", "light"] as const) {
    test(`sidebar purposes and disabled shortcut in ${experienceMode}, ${theme}`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width: 1000, height: 900 });
      // The Projects heading is drawn once there is a project to head.
      const seeded = await seedWorkspace({ repoPrefix: "sidebar-purposes-" });
      await gotoAppShell(page);
      await page.evaluate(
        (preferences) => {
          const key = "@amble:app-settings";
          const settings = JSON.parse(localStorage.getItem(key) ?? "{}");
          localStorage.setItem(key, JSON.stringify({ ...settings, ...preferences }));
        },
        {
          experienceMode,
          theme,
          // A first install keeps Artifacts hidden; show it so its purpose is checked too.
          sidebarNavItems: [...FRESH_INSTALL_ROWS, "artifacts"].map((key) => ({
            key,
            visible: true,
          })),
        },
      );
      await page.reload();
      // The root route redirects once the app loads; record the address after that.
      await expect(page).toHaveURL(/\/(?:new|open-project)(?:\?.*)?$/);
      const originalUrl = page.url();
      // Each control names its purpose in its own tooltip.
      await expectPurposes(page, originalUrl, [
        ["sidebar-library", sidebarTooltipResources.en.library],
        ["sidebar-global-new-workspace", sidebarTooltipResources.en["new-workspace"]],
        ["sidebar-artifacts", sidebarTooltipResources.en.artifacts],
        ["sidebar-schedules", sidebarTooltipResources.en.schedules],
        ["sidebar-dots", sidebarTooltipResources.en.dots],
        ["sidebar-usage-icon", sidebarTooltipResources.en.usage],
        // Signed out, the account button is a Settings button.
        ["sidebar-account-menu", "Settings"],
      ]);

      await openAccountMenu(page);
      await expect(page.getByTestId("sidebar-account")).toBeVisible();
      await page.keyboard.press("Escape");

      for (const width of [1000, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        // A wide window navigates from the Quick Access rail, a phone from its sidebar rows.
        const navigation =
          width === 1000
            ? page.getByTestId("quick-access-bar")
            : page.locator('[role="navigation"][aria-label="Main navigation"]:visible').first();
        if (width === 390) await openCompactSidebar(page);
        await expect(navigation).toBeVisible();
        await expect(navigation.getByTestId("sidebar-customize")).toHaveCount(0);
        if (width < 1000) {
          await expect
            .poll(async () => (await page.getByTestId("agent-list-panel").boundingBox())?.x)
            .toBe(0);
          await expect
            .poll(async () => (await page.getByTestId("agent-list-panel").boundingBox())?.width)
            .toBe(width);
        }
        if (width === 390) {
          // Search is in the phone's top row and New in its bottom bar; the other destinations are
          // on the bottom bar or under More. A compact layout reveals nothing on hover, so their
          // tooltips are checked on the rail above.
          for (const testID of ["sidebar-search", "sidebar-global-new-workspace"]) {
            await expect(page.getByTestId(testID).filter({ visible: true })).toBeVisible();
          }
          await page.getByTestId("sidebar-more").filter({ visible: true }).click();
          const more = page.getByTestId("sidebar-mobile-more-content");
          const dock = page.locator('[data-testid="sidebar-icon-row"]:visible');
          for (const testID of ["sidebar-library", "sidebar-schedules", "sidebar-dots"]) {
            await expect(dock.getByTestId(testID).or(more.getByTestId(testID))).toBeVisible();
          }
          await page.keyboard.press("Escape");
          await expect(more).toBeHidden();
        }
        await page.screenshot({
          path: testInfo.outputPath(`${experienceMode}-${theme}-${width}-sidebar.png`),
        });
      }
      await openSidebarNavSettings(page);
      await expect(page).toHaveURL(/\/settings\/sidebar$/);
      await expect(page.getByTestId("sidebar-nav-section-header")).toBeInViewport();
      await seeded.cleanup();
    });
  }
}
