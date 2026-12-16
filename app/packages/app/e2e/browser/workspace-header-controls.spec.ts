import { writeFile } from "node:fs/promises";
import path from "node:path";
import { test, expect } from "../support/fixtures";
import { getServerId } from "../support/helpers/server-id";
import { buildHostWorkspaceRoute } from "../../src/utils/host-routes";

test("dirty checkout retains its toolbar actions", async ({ page, withWorkspace }, testInfo) => {
  test.setTimeout(150_000);
  const workspace = await withWorkspace({ prefix: "header-controls-" });
  await writeFile(path.join(workspace.repoPath, "pending-change.txt"), "A pending local change\n");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(buildHostWorkspaceRoute(getServerId(), workspace.workspaceId));
  await expect(page.getByTestId("workspace-header-menu-trigger")).toHaveText("");
  await expect(page.getByTestId("workspace-header-menu-trigger")).toHaveAccessibleName(
    "Workspace actions",
  );
  // Publish is an Explorer tab; neither the toolbar nor More carries an entry for it.
  await expect(page.getByTestId("workspace-publish-deploy-button")).toHaveCount(0);
  const explorerToggle = page.getByTestId("workspace-explorer-toggle").first();
  await explorerToggle.click();
  await page.getByTestId("workspace-tab-publish").filter({ visible: true }).click();
  await expect(page.getByTestId("store-publish-panel")).toBeVisible();
  await explorerToggle.click();
  const commit = page.getByTestId("changes-primary-cta");
  const caret = page.getByTestId("changes-primary-cta-caret");
  await expect(commit).toBeVisible({ timeout: 20_000 });
  await expect(commit).toHaveAttribute("aria-label", "Commit");
  await expect(caret).toBeVisible();
  const commitTooltip = page.getByRole("tooltip");
  await commit.hover();
  await expect(commitTooltip).toHaveText("Stages all Changes");
  await page.mouse.move(0, 0);
  await expect(commitTooltip).toBeHidden();
  await caret.focus();
  await page.keyboard.press("Shift+Tab");
  await expect(commit).toBeFocused();
  await expect(commitTooltip).toHaveText("Stages all Changes");
  await caret.focus();
  await expect(commitTooltip).toBeHidden();
  await expect(page.getByTestId("workspace-open-in-editor-primary")).toHaveCount(0);
  await caret.click();
  await expect(page.getByTestId("changes-primary-cta-menu")).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByTestId("workspace-header-menu-trigger").click();
  await expect(page.getByTestId("workspace-header-publish")).toHaveCount(0);
  const editorChoices = page.locator('[data-testid^="workspace-open-in-editor-item-"]');
  const editorCount = await editorChoices.count();
  if (editorCount > 0) await expect(editorChoices.first()).toBeVisible();
  await page.keyboard.press("Escape");
  await page.screenshot({ path: testInfo.outputPath("developer-commit-header.png") });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByTestId("workspace-header-menu-trigger").click();
  await expect(page.getByTestId("changes-menu-commit")).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId("workspace-header-publish")).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("developer-compact-commit-menu.png") });
  await page.keyboard.press("Escape");
  // A phone reaches Publish through the Explorer. The destination selector is its first
  // decision, so it has to be reachable without horizontal scrolling at this width.
  await page.getByTestId("workspace-explorer-toggle").filter({ visible: true }).first().click();
  await page.getByTestId("workspace-tab-publish").filter({ visible: true }).click();
  const publishPanel = page.getByTestId("store-publish-panel");
  await expect(publishPanel).toBeVisible();
  await expect(
    page.getByTestId("store-publish-destination").filter({ visible: true }),
  ).toBeInViewport({ ratio: 1 });
  await expect(page.getByTestId("store-publish-platform-android")).toBeInViewport({ ratio: 1 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.screenshot({ path: testInfo.outputPath("developer-compact-publish-tab.png") });
  await page.keyboard.press("Escape");
});

test("projects without an app keep setup in More", async ({ page, withWorkspace }, testInfo) => {
  const workspace = await withWorkspace({ prefix: "mobile-share-app-" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(buildHostWorkspaceRoute(getServerId(), workspace.workspaceId));
  const headerShare = page.getByTestId("workspace-share-app-button");

  // The desktop header offers Shared Content (builds and videos) even without an app, so it
  // appears once the host reports its features; the phone keeps it in More.
  await expect(headerShare).toHaveText("Shared Content");
  await expect(page.getByTestId("workspace-preview-picker")).toHaveCount(0);
  await expect(page.getByTestId("workspace-run-command")).toHaveCount(0);
  await page.getByTestId("workspace-header-menu-trigger").click();
  await expect(page.getByTestId("workspace-header-menu")).toBeVisible();
  await expect(page.getByTestId("workspace-header-menu")).not.toContainText("Edit scripts");
  await expect(page.getByTestId("workspace-header-previews")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.screenshot({ path: testInfo.outputPath("desktop-share-header.png") });
  await page.setViewportSize({ width: 360, height: 800 });
  await expect(headerShare).toHaveCount(0);
  await expect(page.getByTestId("workspace-header-title")).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("mobile-share-header.png") });

  await page.getByTestId("workspace-header-menu-trigger").click();
  // At phone width the menu is a sheet, which names its content.
  const menu = page.getByTestId("workspace-header-menu-content");
  const menuShare = page.getByTestId("workspace-header-share-app");
  // Shared content also lists builds and videos, so it is offered without an app.
  await expect(menuShare).toHaveText("Shared Content");
  await expect(menu).not.toContainText("Edit scripts");
  await expect(page.getByTestId("workspace-header-previews")).toHaveCount(0);
  await expect(page.getByTestId("workspace-header-copy-path")).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("mobile-share-menu.png"),
    animations: "disabled",
  });
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(headerShare).toHaveText("Shared Content");
  await expect(page.getByTestId("workspace-preview-picker")).toHaveCount(0);
  await expect(page.getByTestId("workspace-run-command")).toHaveCount(0);
});
