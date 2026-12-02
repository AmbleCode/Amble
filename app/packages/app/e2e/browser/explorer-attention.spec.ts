import { expect, test } from "../support/fixtures";
import { seedWorkspace } from "../support/helpers/seed-client";
import { gotoWorkspace } from "../support/helpers/launcher";
import { ensureExplorerSidebar } from "../support/helpers/workspace-tabs";

test("Agents is a default Explorer tab, reopens there and receives legacy attention links", async ({
  page,
}) => {
  const workspace = await seedWorkspace({ repoPrefix: "explorer-attention-" });
  try {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoWorkspace(page, workspace.workspaceId);
    const workspaceUrl = new URL(page.url());
    const main = page.getByTestId("workspace-pane-main");
    const mainTabs = await main.locator('[data-testid^="workspace-tab-"]').count();
    const explorer = await ensureExplorerSidebar(page);
    const agents = explorer.getByTestId("workspace-tab-workspace_attention");
    await agents.click();
    await expect(explorer.getByTestId("workspace-attention-explorer")).toBeVisible();
    await expect(explorer.getByTestId("activity-no-match")).toBeVisible();
    await expect
      .poll(() =>
        agents
          .getByText("Agents", { exact: true })
          .evaluate((element) => element.scrollWidth <= element.clientWidth),
      )
      .toBe(true);
    await expect(main.locator('[data-testid^="workspace-tab-"]')).toHaveCount(mainTabs);
    await page.mouse.move(700, 500);
    await expect(page.getByRole("tooltip")).not.toBeVisible();
    await page.screenshot({
      path: "../../../output/explorer-attention-20261013/workspace-desktop.png",
    });
    await agents.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Close", exact: true }).click();
    await expect(agents).toHaveCount(0);
    await explorer.getByRole("button", { name: "New tab", exact: true }).click();
    await page.getByRole("menuitem", { name: /^Agents/ }).click();
    await expect(explorer.getByTestId("workspace-attention-explorer")).toBeVisible();
    await expect(main.locator('[data-testid^="workspace-tab-"]')).toHaveCount(mainTabs);
    await page.goto(workspaceUrl.pathname + "/attention");
    await expect(page.getByTestId("workspace-attention-explorer")).toBeVisible();
    await expect(page.getByTestId("workspace-attention-screen")).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(workspaceUrl.pathname + "/attention");
    await expect(page.getByTestId("explorer-tab-agents")).toBeVisible();
    await expect(page.getByTestId("workspace-attention-explorer")).toBeVisible();
    await expect(page.getByTestId("explorer-close")).toBeVisible();
    await page.mouse.move(200, 600);
    await expect(page.getByRole("tooltip")).not.toBeVisible();
    await page.screenshot({
      path: "../../../output/explorer-attention-20261013/workspace-compact.png",
    });
    await page.getByTestId("explorer-close").click();
    await expect(page.getByTestId("workspace-attention-explorer")).toHaveCount(0);
  } finally {
    await workspace.cleanup();
  }
});
