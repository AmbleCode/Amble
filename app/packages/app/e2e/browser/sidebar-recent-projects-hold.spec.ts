import { expect, test, type Page } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import {
  expectMobileAgentSidebarVisible,
  openMobileAgentSidebar,
} from "../support/helpers/sidebar";
import { waitForSidebarHydration } from "../support/helpers/workspace-ui";

async function holdNewRow(page: Page): Promise<void> {
  const row = page.getByTestId("sidebar-global-new-workspace").filter({ visible: true });
  const box = (await row.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  // The row's long press fires after 500ms.
  await page.waitForTimeout(800);
  await page.mouse.up();
}

test("holding New on a phone starts work in a recent project", async ({ page, withWorkspace }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await withWorkspace({ prefix: "recent-hold-" });
  await gotoAppShell(page);
  await openMobileAgentSidebar(page);
  await waitForSidebarHydration(page);
  // The hold is offered once a recent project exists, which needs the workspaces as well as the
  // project row; before that the same gesture is a plain press on New.
  await expect(
    page.locator('[data-testid^="sidebar-workspace-row-"]').filter({ visible: true }).first(),
  ).toBeVisible();
  // Until the recent projects have loaded, the same gesture is a plain press and opens New. No
  // element announces that moment, so go back and hold again.
  // A sheet's test id is on its scrolled content.
  const menu = page.getByTestId("recent-projects-menu-content");
  // The app starts on New, so "did not navigate" means the address the hold began on.
  let heldOn = "";
  await expect(async () => {
    if (heldOn) {
      await gotoAppShell(page);
      await openMobileAgentSidebar(page);
    }
    await expectMobileAgentSidebarVisible(page);
    heldOn = page.url();
    await holdNewRow(page);
    await expect(menu).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 60_000 });
  await expect(page).toHaveURL(heldOn);
  await menu.locator('[data-testid^="recent-project-"]').first().click();
  await expect(page).toHaveURL(/\/new\?.*projectId=/);
});

test("a plain press on New still opens New with no project chosen", async ({
  page,
  withWorkspace,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await withWorkspace({ prefix: "recent-tap-" });
  await gotoAppShell(page);
  await openMobileAgentSidebar(page);
  await waitForSidebarHydration(page);

  await page.getByTestId("sidebar-global-new-workspace").filter({ visible: true }).click();

  await expect(page).toHaveURL(/\/new\b/);
  await expect(page).not.toHaveURL(/projectId=/);
  await expect(page.getByTestId("recent-projects-menu-content")).toBeHidden();
});
