import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { getServerId } from "../support/helpers/server-id";
import { seedWorkspace } from "../support/helpers/seed-client";

for (const width of [1280, 390]) {
  test(`label arrangement modes persist at ${width}px`, async ({ page }, testInfo) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: 900 });
    const first = await seedWorkspace({
      repoPrefix: "label-sort-first-",
      title: "First labelled workspace",
    });
    const second = await seedWorkspace({
      repoPrefix: "label-sort-second-",
      title: "Second labelled workspace",
    });
    try {
      for (const seeded of [first, second]) {
        await seeded.client.setWorkspaceLabel({
          workspaceId: seeded.workspaceId,
          label: { name: "Shared label", color: "red" },
          assigned: true,
        });
      }
      await gotoAppShell(page);
      const openCompactSidebar = async () => {
        if (width === 390)
          await page.getByRole("button", { name: "Open menu", exact: true }).click();
      };
      await openCompactSidebar();
      const openMenu = async () => {
        await page.getByTestId("sidebar-display-preferences-menu").click();
      };
      const selectMode = async (mode: string) => {
        await openMenu();
        await page.getByTestId("sidebar-display-grouping").click();
        await expect(page.getByTestId("sidebar-grouping-project")).toBeVisible();
        await expect(page.getByTestId("sidebar-grouping-projectLabel")).toHaveCount(0);
        await expect(page.getByTestId("sidebar-grouping-label")).toBeVisible();
        await expect(page.getByTestId("sidebar-grouping-none")).toBeVisible();
        if (mode === "label") {
          await page.waitForTimeout(500);
          await page.screenshot({ path: testInfo.outputPath("arrangement-options.png") });
        }
        // A sidebar update can rebuild the menu and close the submenu before the press lands.
        await expect(async () => {
          const choice = page.getByTestId(`sidebar-grouping-${mode}`);
          if (!(await choice.isVisible())) {
            if ((await page.getByTestId("sidebar-display-grouping").count()) === 0)
              await openMenu();
            await page.getByTestId("sidebar-display-grouping").click({ timeout: 3_000 });
          }
          await choice.click({ timeout: 3_000 });
        }).toPass({ timeout: 45_000 });
        await expect(page.getByTestId("sidebar-display-preferences-content")).toHaveCount(0);
      };
      await selectMode("label");
      const group = page.getByTestId("sidebar-status-group-rows-label:shared label");
      for (const seeded of [first, second]) {
        await expect(
          group.getByTestId(`sidebar-workspace-row-${getServerId()}:${seeded.workspaceId}`),
        ).toBeVisible();
      }
      await page.waitForTimeout(500); // Let the retained panel/menu animation settle before evidence.
      await page.screenshot({ path: testInfo.outputPath("label-groups.png") });
      await page.reload();
      await openCompactSidebar();
      await expect(group).toBeVisible({ timeout: 30_000 });
      await selectMode("project");
      await expect(page.locator('[data-testid^="sidebar-project-row-"]').first()).toBeVisible();
      const openProjectMenu = async (projectKey: string) => {
        if (width === 390) await page.getByTestId(`sidebar-project-kebab-${projectKey}`).click();
        else await page.getByTestId(`sidebar-project-row-${projectKey}`).click({ button: "right" });
      };
      await openProjectMenu(first.projectKey);
      const firstToggle = page.getByTestId(
        `sidebar-project-menu-group-by-label-${first.projectKey}`,
      );
      await expect(firstToggle).toHaveAttribute("aria-checked", "false");
      await firstToggle.click();
      await page.reload();
      await openCompactSidebar();
      await openProjectMenu(second.projectKey);
      const secondToggle = page.getByTestId(
        `sidebar-project-menu-group-by-label-${second.projectKey}`,
      );
      await expect(secondToggle).toHaveAttribute("aria-checked", "false");
      await secondToggle.click();
      await openProjectMenu(first.projectKey);
      await expect(firstToggle).toHaveAttribute("aria-checked", "true");
      await firstToggle.click();
      await openProjectMenu(second.projectKey);
      await expect(secondToggle).toHaveAttribute("aria-checked", "true");
      await page.waitForTimeout(500); // Let the retained panel/menu animation settle before evidence.
      await page.screenshot({ path: testInfo.outputPath("sort-menu.png") });
    } finally {
      await second.cleanup();
      await first.cleanup();
    }
  });
}
