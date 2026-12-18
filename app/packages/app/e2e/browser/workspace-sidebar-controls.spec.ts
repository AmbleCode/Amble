import { test, expect } from "../support/fixtures";
import { gotoWorkspace } from "../support/helpers/launcher";
import { seedWorkspace } from "../support/helpers/seed-client";
import { getServerId } from "../support/helpers/server-id";
import {
  closeMobileAgentSidebar,
  expectMobileAgentSidebarHidden,
  expectMobileAgentSidebarVisible,
} from "../support/helpers/sidebar";
import { buildWorkspaceTabPersistenceKey } from "../../src/workspace-tabs/model";
import { WorkspaceLayoutPersistedStateSchema } from "../../src/stores/workspace-layout-storage";
import type { SplitNode } from "../../src/stores/workspace-layout-store";

test("sidebar collapse has one owner and compact keeps both distinct openers", async ({
  page,
  withWorkspace,
}, testInfo) => {
  test.setTimeout(180_000);
  const workspace = await withWorkspace({ prefix: "sidebar-controls-long-project-name-" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await workspace.navigateTo();
  const collapse = page.getByTestId("sidebar-close").filter({ visible: true });
  const menu = page.getByTestId("menu-button").filter({ visible: true });
  await expect(collapse).toBeVisible();
  await expect(menu).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("desktop-open.png") });

  await collapse.click();
  await expect(menu).toHaveCount(1);
  await expect(menu).toHaveAttribute("aria-expanded", "false");
  await expect(collapse).toHaveCount(0);
  await page.reload();
  await expect(menu).toHaveCount(1);
  await menu.click();
  await expect(collapse).toBeVisible();
  await expect(menu).toHaveCount(0);

  await page.setViewportSize({ width: 900, height: 800 });
  await expect(collapse).toBeInViewport({ ratio: 1 });
  await expect(menu).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("desktop-narrow.png") });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect(menu).toHaveCount(1);
  const explorerToggle = page.getByTestId("workspace-explorer-toggle").filter({ visible: true });
  await expect(explorerToggle).toHaveCount(1);
  await expect(explorerToggle).toBeInViewport({ ratio: 1 });
  await page.screenshot({ path: testInfo.outputPath("compact.png") });
  await menu.click();
  // The phone sidebar has no close button; it closes with the sidebar shortcut.
  await expectMobileAgentSidebarVisible(page);
  await closeMobileAgentSidebar(page);
  await expectMobileAgentSidebarHidden(page);
  await explorerToggle.click();
  const explorer = page.getByTestId("workspace-explorer-sidebar").filter({ visible: true });
  await expect(explorer.getByTestId("workspace-tab-files")).toBeVisible();
  await expect(explorer.getByTestId("workspace-tab-changes_tree")).toBeVisible();
});

test("Files and Changes stay reachable with a saved replacement main pane", async ({
  page,
}, testInfo) => {
  test.setTimeout(180_000);
  const workspace = await seedWorkspace({ repoPrefix: "explorer-opener-" });
  try {
    await page.addInitScript(() => {
      const key = "@paseo:app-settings";
      const settings = JSON.parse(localStorage.getItem(key) ?? "{}");
      localStorage.setItem(key, JSON.stringify({ ...settings, theme: "light" }));
    });
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoWorkspace(page, workspace.workspaceId);
    const key = buildWorkspaceTabPersistenceKey({
      serverId: getServerId(),
      workspaceId: workspace.workspaceId,
    });
    if (!key) throw new Error("Missing workspace persistence key");
    await expect
      .poll(() => page.evaluate(() => localStorage.getItem("workspace-layout-state")))
      .not.toBeNull();
    const saved = JSON.parse(
      (await page.evaluate(() => localStorage.getItem("workspace-layout-state")))!,
    );
    saved.state = WorkspaceLayoutPersistedStateSchema.parse(saved.state);
    const layout = saved.state.layoutByWorkspace[key];
    const replaceMainId = (node: SplitNode): void => {
      if (node.kind === "pane") {
        if (node.pane.id === "main") node.pane.id = "restored-main-pane";
      } else node.group.children.forEach(replaceMainId);
    };
    replaceMainId(layout.root);
    if (layout.focusedPaneId === "main") layout.focusedPaneId = "restored-main-pane";
    await page.evaluate(
      (value) => localStorage.setItem("workspace-layout-state", value),
      JSON.stringify(saved),
    );
    await page.reload();
    await expect(page.getByTestId("workspace-pane-restored-main-pane")).toBeVisible();

    const toggle = page.getByTestId("workspace-explorer-toggle").filter({ visible: true });
    const explorer = page.getByTestId("workspace-explorer-sidebar").filter({ visible: true });
    await expect(toggle).toHaveCount(1);
    await expect(toggle).toBeInViewport({ ratio: 1 });
    const title = await page.getByTestId("workspace-header-title").boundingBox();
    const button = await toggle.boundingBox();
    expect(title).not.toBeNull();
    expect(button).not.toBeNull();
    expect(button!.y).toBeLessThan(title!.y + title!.height);
    await page.screenshot({ path: testInfo.outputPath("files-opener-light.png") });

    await toggle.click();
    await expect(explorer.getByTestId("workspace-tab-files")).toBeVisible();
    await expect(explorer.getByTestId("workspace-tab-changes_tree")).toBeVisible();
    await expect(toggle).toHaveCount(1);
    await explorer.getByTestId("workspace-tab-changes_tree").click();
    await expect(explorer.getByTestId("changes-tree-panel")).toBeVisible();
    await toggle.click();
    await expect(explorer).toHaveCount(0);
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await page.setViewportSize({ width: 900, height: 800 });
    await expect(toggle).toBeInViewport({ ratio: 1 });
    await page.screenshot({ path: testInfo.outputPath("files-opener-narrow-light.png") });
    await toggle.click();
    await expect(explorer.getByTestId("changes-tree-panel")).toBeVisible();
    await expect(page.getByTestId("workspace-pane-restored-main-pane")).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("files-open-light.png") });

    await toggle.click();
    const modifier = process.platform === "darwin" ? "Meta" : "Control";
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.keyboard.press(`${modifier}+Shift+F`);
    await expect(page.getByRole("button", { name: "Exit focus mode" })).toBeVisible();
    // Focus mode hides the Explorer toggle; leaving it brings the toggle and Files back.
    await expect(toggle).toHaveCount(0);
    await page.getByRole("button", { name: "Exit focus mode" }).click();
    await expect(page.getByRole("button", { name: "Exit focus mode" })).toHaveCount(0);
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(explorer).toBeVisible();
  } finally {
    await workspace.cleanup();
  }
});
