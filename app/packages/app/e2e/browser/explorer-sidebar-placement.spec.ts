import { expect, test } from "../support/fixtures";
import { gotoWorkspace } from "../support/helpers/launcher";
import { seedWorkspace } from "../support/helpers/seed-client";
import {
  ensureExplorerSidebar,
  waitForWorkspaceTabsVisible,
} from "../support/helpers/workspace-tabs";

test("moves Explorer immediately, retains its panels and remembers placement", async ({
  page,
}, testInfo) => {
  const workspace = await seedWorkspace({ repoPrefix: "explorer-placement-" });
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoWorkspace(page, workspace.workspaceId);
    await waitForWorkspaceTabsVisible(page);
    const explorer = await ensureExplorerSidebar(page);
    const rail = explorer.getByTestId("explorer-sidebar-tab-rail");
    const main = page.getByTestId("workspace-pane-main").filter({ visible: true });
    const changesTab = explorer.getByTestId("workspace-tab-changes_tree");
    await changesTab.click();
    const changes = explorer.getByTestId("changes-tree-panel");
    await expect(changes).toBeVisible();
    await changes.evaluate((element) => {
      element.setAttribute("data-placement-retained", "yes");
    });
    const originalWidth = (await explorer.boundingBox())!.width;
    const layoutBefore = await page.evaluate(() => localStorage.getItem("workspace-layout-state"));

    const expectSide = async (side: "left" | "right") => {
      await expect
        .poll(async () => {
          const dockBox = (await explorer.boundingBox())!;
          const mainBox = (await main.boundingBox())!;
          return dockBox.x < mainBox.x ? "left" : "right";
        })
        .toBe(side);
    };
    const menu = async () => {
      // Right-click blank rail space, outside the individual tab's own menu.
      const box = (await rail.boundingBox())!;
      await rail.click({ button: "right", position: { x: box.width / 2, y: box.height - 2 } });
      await expect(page.getByTestId("explorer-sidebar-tab-configuration")).toBeVisible();
    };

    await expectSide("right");
    await menu();
    await page.getByRole("menuitem", { name: "Move Explorer left", exact: true }).click();
    await expectSide("left");
    await expect(changes).toHaveAttribute("data-placement-retained", "yes");
    await expect(changes).toBeVisible();
    expect((await explorer.boundingBox())!.width).toBeCloseTo(originalWidth, 0);
    expect(await page.evaluate(() => localStorage.getItem("workspace-layout-state"))).toBe(
      layoutBefore,
    );
    await page.screenshot({ path: testInfo.outputPath("explorer-left-desktop.png") });

    await menu();
    await expect(
      page.getByRole("menuitem", { name: "Move Explorer right", exact: true }),
    ).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("explorer-placement-menu.png") });
    await page.keyboard.press("Escape");
    await page.reload();
    await waitForWorkspaceTabsVisible(page);
    await expect(changes).toBeVisible();
    await expectSide("left");
    await page.setViewportSize({ width: 1000, height: 800 });
    await expectSide("left");
    await page.screenshot({ path: testInfo.outputPath("explorer-left-narrow.png") });

    await menu();
    await page.getByRole("menuitem", { name: "Move Explorer right", exact: true }).click();
    await expectSide("right");
    await expect(changes).toBeVisible();
    await menu();
    await page.getByRole("menuitem", { name: "Use automatic placement", exact: true }).click();
    await expectSide("right");
    await menu();
    await expect(
      page.getByRole("menuitem", { name: "Use automatic placement", exact: true }),
    ).toHaveCount(0);
  } finally {
    await workspace.cleanup();
  }
});
