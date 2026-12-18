import type { Locator } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { test, expect } from "../support/fixtures";
import { openWorkspaceContextMenu } from "../support/helpers/sidebar";
import { getServerId } from "../support/helpers/server-id";

test("beside workspaces keep their own files and a way back to the sidebar", async ({
  page,
  withWorkspace,
}, testInfo) => {
  test.setTimeout(180_000);
  await page.setViewportSize({ width: 1900, height: 1000 });
  const primary = await withWorkspace({ prefix: "beside-files-primary-" });
  const secondary = await withWorkspace({ prefix: "beside-files-secondary-" });
  await writeFile(path.join(primary.repoPath, "primary-only.txt"), "one\n");
  await writeFile(path.join(secondary.repoPath, "secondary-only.txt"), "two\n");
  await primary.navigateTo();
  const serverId = getServerId();
  const first = page.getByTestId(`workspace-deck-entry-${serverId}:${primary.workspaceId}`);
  const second = page.getByTestId(`workspace-deck-entry-${serverId}:${secondary.workspaceId}`);
  await openWorkspaceContextMenu(page, secondary.workspaceId);
  await page.getByText("Open beside on right", { exact: true }).click();
  await expect(second).toBeVisible();

  const firstHeading = page.getByTestId(
    `workspace-pair-heading-${serverId}:${primary.workspaceId}`,
  );
  const secondHeading = page.getByTestId(
    `workspace-pair-heading-${serverId}:${secondary.workspaceId}`,
  );
  // The pane's name button carries the focus state.
  const focusPane = (heading: Locator) => heading.locator("[aria-pressed]").click();
  const openFiles = async (pane: Locator) => {
    const toggle = pane.getByTestId("workspace-explorer-toggle").first();
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await pane.getByTestId("workspace-tab-files").first().click();
  };
  const firstFile = first
    .getByTestId("file-explorer-tree-scroll")
    .getByText("primary-only.txt", { exact: true });
  const secondFile = second
    .getByTestId("file-explorer-tree-scroll")
    .getByText("secondary-only.txt", { exact: true });

  await focusPane(secondHeading);
  await openFiles(second);
  await expect(secondFile).toBeVisible({ timeout: 30_000 });

  await focusPane(firstHeading);
  await expect(secondFile).toBeVisible();
  await openFiles(first);
  await expect(firstFile).toBeVisible({ timeout: 30_000 });

  await focusPane(secondHeading);
  await expect(firstFile).toBeVisible();
  await expect(secondFile).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("beside-files.png") });

  // A reload starts with the second workspace unfocused; its files must still load.
  await page.reload();
  await expect(firstFile).toBeVisible({ timeout: 30_000 });
  await expect(secondFile).toBeVisible({ timeout: 30_000 });

  // With the main sidebar closed, the left pane heading offers it back.
  const row = page.getByTestId(`sidebar-workspace-row-${serverId}:${secondary.workspaceId}`);
  await expect(row).toBeVisible();
  const modifier = process.platform === "darwin" ? "Meta+b" : "Control+.";
  await page.keyboard.press(modifier);
  await expect(row).toBeHidden();
  const menu = firstHeading.getByTestId("menu-button");
  await expect(menu).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("beside-sidebar-closed.png") });
  await menu.click();
  await expect(row).toBeVisible();
});
