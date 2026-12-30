import { expect, test } from "../support/fixtures";
import { seedWorkspace } from "../support/helpers/seed-client";
import { gotoWorkspace } from "../support/helpers/launcher";
import { ensureExplorerSidebar } from "../support/helpers/workspace-tabs";

test("Explorer has no Agents tab and an old attention link opens Changes", async ({
  page,
}, testInfo) => {
  const workspace = await seedWorkspace({ repoPrefix: "explorer-attention-" });
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoWorkspace(page, workspace.workspaceId);
    const workspaceUrl = new URL(page.url());
    const main = page.getByTestId("workspace-pane-main");
    // The empty workspace opens its first tab after it loads; count once it is there.
    await expect(main.locator('[data-testid^="workspace-tab-"]').first()).toBeVisible();
    const mainTabs = await main.locator('[data-testid^="workspace-tab-"]').count();
    const explorer = await ensureExplorerSidebar(page);
    await expect(explorer.getByTestId("workspace-tab-changes_tree")).toBeVisible();
    await expect(explorer.getByTestId("workspace-tab-workspace_attention")).toHaveCount(0);
    await explorer.getByRole("button", { name: "New tab", exact: true }).click();
    await expect(page.getByRole("menuitem").first()).toBeVisible();
    await expect(page.getByRole("menuitem", { name: /^Agents/ })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(main.locator('[data-testid^="workspace-tab-"]')).toHaveCount(mainTabs);
    await page.goto(workspaceUrl.pathname + "/attention");
    await expect(page.getByTestId("changes-tree-panel").filter({ visible: true })).toBeVisible();
    await expect(page.getByTestId("workspace-attention-explorer")).toHaveCount(0);
    await expect(page.getByTestId("workspace-attention-screen")).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(workspaceUrl.pathname + "/attention");
    await expect(page.getByTestId("changes-tree-panel").filter({ visible: true })).toBeVisible();
    await expect(page.getByTestId("explorer-tab-agents")).toHaveCount(0);
    const closeExplorer = page
      .getByTestId("workspace-explorer-sidebar")
      .getByRole("button", { name: "Close Explorer sidebar" });
    await expect(closeExplorer).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath("attention-link-compact.png") });
    await closeExplorer.click();
    await expect(closeExplorer).not.toBeInViewport();
  } finally {
    await workspace.cleanup();
  }
});
