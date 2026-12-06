import { expect, test, type Page } from "../support/fixtures";
import { buildHostWorkspaceRoute } from "../../src/utils/host-routes";
import { getServerId } from "../support/helpers/server-id";

async function openWorkspace(page: Page, workspaceId: string): Promise<void> {
  await page.goto(buildHostWorkspaceRoute(getServerId(), workspaceId));
  await expect(page.getByTestId("workspace-header-title")).toBeVisible({ timeout: 30_000 });
}

async function openWorkspaceMenu(page: Page): Promise<void> {
  await page.getByTestId("workspace-header-menu-trigger").click();
  await expect(page.getByTestId("workspace-header-menu")).toBeVisible();
}

test.describe("known-issue screens", () => {
  test("conversation handoff import opens from Import session", async ({ page, withWorkspace }) => {
    test.setTimeout(120_000);
    const workspace = await withWorkspace({ prefix: "known-conversation-" });
    await openWorkspace(page, workspace.workspaceId);

    await openWorkspaceMenu(page);
    await page.getByTestId("workspace-header-import-agent").click();
    await expect(page.getByTestId("import-session-sheet")).toBeVisible({ timeout: 30_000 });

    await page.getByTestId("import-session-conversation-tab").click();
    await expect(page.getByTestId("conversation-handoff")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("conversation-handoff-input")).toBeVisible();
  });

  test("Compare implementations is held back but its screen still opens directly", async ({
    page,
    withWorkspace,
  }) => {
    test.setTimeout(120_000);
    const workspace = await withWorkspace({ prefix: "known-compare-" });
    await openWorkspace(page, workspace.workspaceId);

    await openWorkspaceMenu(page);
    await expect(page.getByTestId("workspace-header-compare-implementations")).toHaveCount(0);
    await page.keyboard.press("Escape");

    await page.goto(
      `/h/${getServerId()}/compare-implementations?workspaceId=${workspace.workspaceId}`,
    );
    await expect(page.getByTestId("comparison-screen")).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByText("Compare implementations", { exact: true }).filter({ visible: true }).first(),
    ).toBeVisible();
  });
});
