import { expect, test, type Page } from "../support/fixtures";
import { buildHostWorkspaceRoute } from "../../src/utils/host-routes";
import { getServerId } from "../support/helpers/server-id";

const APP_SETTINGS_KEY = "@paseo:app-settings";

async function openWorkspace(page: Page, workspaceId: string): Promise<void> {
  await page.goto(buildHostWorkspaceRoute(getServerId(), workspaceId));
  await expect(page.getByTestId("workspace-header-title")).toBeVisible({ timeout: 30_000 });
}

async function openWorkspaceMenu(page: Page): Promise<void> {
  await page.getByTestId("workspace-header-menu-trigger").click();
  await expect(page.getByTestId("workspace-header-menu")).toBeVisible();
}

test.describe("known-issue screens", () => {
  test("session handoff export and import open from the workspace More menu", async ({
    page,
    withWorkspace,
  }) => {
    test.setTimeout(120_000);
    const workspace = await withWorkspace({ prefix: "known-handoff-" });
    await openWorkspace(page, workspace.workspaceId);

    await openWorkspaceMenu(page);
    await page.getByTestId("workspace-session-bundle").click();

    const sheet = page.getByTestId("session-bundle-sheet");
    await expect(sheet).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Export", exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Import reference", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Import reference", exact: true }),
    ).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("session-bundle-validate")).toBeVisible();
  });

  test("Compare implementations opens from the workspace More menu", async ({
    page,
    withWorkspace,
  }) => {
    test.setTimeout(120_000);
    const workspace = await withWorkspace({ prefix: "known-compare-" });
    await openWorkspace(page, workspace.workspaceId);

    await page.evaluate((key) => {
      const settings = JSON.parse(localStorage.getItem(key) ?? "{}");
      settings.compareImplementationsEnabled = true;
      localStorage.setItem(key, JSON.stringify(settings));
    }, APP_SETTINGS_KEY);
    await page.reload();
    await expect(page.getByTestId("workspace-header-title")).toBeVisible({ timeout: 30_000 });

    await openWorkspaceMenu(page);
    const entry = page.getByTestId("workspace-header-compare-implementations");
    await expect(entry).toHaveText("Try two ways");
    await entry.click();

    await expect(page.getByTestId("comparison-screen")).toBeVisible({ timeout: 30_000 });
    await expect(
      page.getByText("Compare implementations", { exact: true }).filter({ visible: true }).first(),
    ).toBeVisible();
  });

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
});
