import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { openCompactSidebar } from "../support/helpers/usage-sidebar-item";
import { openSidebarNavSettings } from "../support/helpers/sidebar-nav-settings";
import { sidebarTooltipResources } from "../../src/i18n/resources/sidebar-tooltips";

for (const experienceMode of ["developer", "guided"] as const) {
  for (const theme of ["dark", "light"] as const) {
    test(`sidebar purposes and disabled shortcut in ${experienceMode}, ${theme}`, async ({
      page,
    }, testInfo) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await gotoAppShell(page);
      await page.evaluate(
        (preferences) => {
          const key = "@paseo:app-settings";
          const settings = JSON.parse(localStorage.getItem(key) ?? "{}");
          localStorage.setItem(key, JSON.stringify({ ...settings, ...preferences }));
        },
        { experienceMode, theme },
      );
      await page.reload();
      // The root route redirects once the app loads; record the address after that.
      await expect(page).toHaveURL(/\/open-project$/);
      const originalUrl = page.url();
      for (const [testID, description] of [
        ["sidebar-search", sidebarTooltipResources.en.search],
        ["sidebar-library", sidebarTooltipResources.en.library],
        ["sidebar-global-new-workspace", sidebarTooltipResources.en["new-workspace"]],
        ["sidebar-artifacts", sidebarTooltipResources.en.artifacts],
        ["sidebar-schedules", sidebarTooltipResources.en.schedules],
        ["sidebar-dots", sidebarTooltipResources.en.dots],
        ["sidebar-settings", sidebarTooltipResources.en.settings],
        ["sidebar-usage-icon", sidebarTooltipResources.en.usage],
        ["sidebar-help", sidebarTooltipResources.en.help],
        ["sidebar-more", sidebarTooltipResources.en.more],
      ]) {
        await page.locator(`[data-testid="${testID}"]:visible`).first().hover();
        await expect(page.getByText(description, { exact: true })).toBeVisible();
        await expect(page).toHaveURL(originalUrl);
      }

      await page.locator('[data-testid="sidebar-more"]:visible').click();
      await expect(page.getByTestId("sidebar-account")).toBeVisible();
      await expect(page.getByText(sidebarTooltipResources.en.more, { exact: true })).toBeHidden();
      await page.keyboard.press("Escape");

      for (const width of [1440, 390, 320]) {
        await page.setViewportSize({ width, height: 900 });
        const navigation = page
          .locator('[role="navigation"][aria-label="Main navigation"]:visible')
          .first();
        if (width === 390) await openCompactSidebar(page);
        await expect(navigation).toBeVisible();
        await expect(navigation.getByTestId("sidebar-customize")).toHaveCount(0);
        if (width < 1440) {
          await expect
            .poll(async () => (await page.getByTestId("agent-list-panel").boundingBox())?.x)
            .toBe(0);
          await expect
            .poll(async () => (await page.getByTestId("agent-list-panel").boundingBox())?.width)
            .toBe(width);
        }
        await page.screenshot({
          path: testInfo.outputPath(`${experienceMode}-${theme}-${width}-sidebar.png`),
        });
      }
      await openSidebarNavSettings(page);
      await expect(page).toHaveURL(/\/settings\/appearance$/);
      await expect(page.getByTestId("sidebar-nav-section-header")).toBeInViewport();
    });
  }
}
