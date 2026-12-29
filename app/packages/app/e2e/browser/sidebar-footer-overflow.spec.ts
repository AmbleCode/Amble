// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, test } from "../support/fixtures";
import { addProjectFlow } from "../support/helpers/add-project-flow";
import { gotoAppShell } from "../support/helpers/app";
import {
  expectBarTouchControls,
  seedDockedSidebarWidth,
} from "../support/helpers/sidebar-footer-overflow";

const MIN_SIDEBAR_WIDTH = 200;

test.describe("Docked sidebar and Quick Access Bar on a touch screen", () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: true });

  test("a narrow docked sidebar keeps Add project, Usage, Settings and Help reachable", async ({
    page,
  }) => {
    await seedDockedSidebarWidth(page, MIN_SIDEBAR_WIDTH);
    await gotoAppShell(page);
    await expectBarTouchControls(page, "sidebar-usage", [
      "sidebar-footer-overflow",
      "sidebar-settings",
    ]);
    await expect(page.getByTestId("sidebar-add-project")).toBeInViewport({ ratio: 1 });

    await test.step("the caret holds what does not fit, and Help opens from it", async () => {
      await page.getByTestId("sidebar-footer-overflow").click();
      for (const testID of ["sidebar-hosts-trigger", "sidebar-help", "sidebar-reorder"]) {
        await expect(page.getByTestId(testID)).toBeInViewport({ ratio: 1 });
      }
      await page.getByTestId("sidebar-help").click();
      await expect(page.getByRole("menuitem", { name: "What's new" })).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menuitem", { name: "What's new" })).toBeHidden();
    });

    await test.step("Usage opens from its footer row", async () => {
      await page.getByTestId("sidebar-usage").click();
      await expect(page.getByTestId("usage-modal")).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(page.getByTestId("usage-modal")).toBeHidden();
    });

    await test.step("Add project and Settings shortcuts still work", async () => {
      await page.keyboard.press("Control+o");
      await expect(addProjectFlow(page)).toBeVisible();
      await page.keyboard.press("Escape");
      await expect(addProjectFlow(page)).toBeHidden();
      await page.keyboard.press("Control+,");
      await expect(page).toHaveURL(/\/settings\/general$/);
    });
  });
});
