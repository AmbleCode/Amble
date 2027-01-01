import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { test, expect } from "../support/fixtures";
import { submitMessage } from "../support/helpers/composer";
import { openAgentRoute } from "../support/helpers/mock-agent";
import { seedWorkspace } from "../support/helpers/seed-client";

const SHOTS = "../../../output/publish-setup-assistant";
const APP_JSON = `${JSON.stringify({ expo: { name: "Demo" } }, null, 2)}\n`;

// The approval card is one of Amble's own checks, which a fresh install has off.
test.use({
  viewport: { width: 1280, height: 860 },
  e2eInjectPaseoTools: true,
  e2eAmblePermissions: true,
});

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "@amble:app-settings",
      JSON.stringify({ experienceMode: "developer", theme: "dark" }),
    );
  });
});

async function openPublishTab(page: import("@playwright/test").Page) {
  const tab = page.getByTestId("workspace-tab-publish").filter({ visible: true });
  // Resizing closes the explorer a moment later, so opening it and picking the tab retry together.
  await expect(async () => {
    if (!(await tab.isVisible()))
      await page.getByTestId("workspace-explorer-toggle").first().click();
    await tab.click({ timeout: 3_000 });
  }).toPass({ timeout: 60_000 });
}

test("Publish and Release tools open the assistant with the request written", async ({
  page,
  withWorkspace,
}) => {
  test.setTimeout(180_000);
  const workspace = await withWorkspace({ prefix: "publish-assistant-" });
  writeFileSync(path.join(workspace.repoPath, "app.json"), APP_JSON);
  await workspace.navigateTo();
  await openPublishTab(page);
  const row = page.getByTestId("publish-setup-assistant");
  await expect(row).toBeVisible({ timeout: 60_000 });
  await page.screenshot({ path: `${SHOTS}/1-publish.png` });

  await page.getByTestId("store-publish-tools").click();
  await expect(row).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/2-release-tools.png` });

  await page.setViewportSize({ width: 390, height: 844 });
  await openPublishTab(page);
  if (!(await row.isVisible())) await page.getByTestId("store-publish-tools").click();
  await expect(row).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/3-release-tools-phone.png` });

  await page.getByTestId("publish-setup-assistant-open").click();
  await expect(page.getByRole("textbox", { name: /message/i }).first()).toHaveValue(
    /Help me set up Publish/,
  );
  await page.screenshot({ path: `${SHOTS}/4-new-chat.png` });
});

test("a setup change waits for the person's approval in the chat", async ({ page }) => {
  test.setTimeout(180_000);
  const workspace = await seedWorkspace({ repoPrefix: "publish-approval-" });
  const appJson = path.join(workspace.repoPath, "app.json");
  writeFileSync(appJson, APP_JSON);
  try {
    const client = workspace.client as unknown as DaemonClient;
    await client.patchDaemonConfig({
      providers: {
        "publish-test": {
          extends: "acp",
          label: "Publish test agent",
          enabled: true,
          command: [
            process.execPath,
            path.resolve(__dirname, "../support/fixtures/publish-setup-acp.cjs"),
          ],
        },
      },
    });
    await expect
      .poll(
        async () =>
          (await client.getProvidersSnapshot({ cwd: workspace.repoPath })).entries.find(
            (entry) => entry.provider === "publish-test",
          )?.status,
        { timeout: 30_000 },
      )
      .toBe("ready");
    const agent = await client.createAgent({
      provider: "publish-test",
      cwd: workspace.repoPath,
      workspaceId: workspace.workspaceId,
      modeId: "default",
      title: "Publish setup",
    });
    await openAgentRoute(page, { workspaceId: workspace.workspaceId, agentId: agent.id });
    await submitMessage(page, "Set my iOS bundle identifier to com.example.demo");

    const apply = page.getByTestId("permission-request-action-apply");
    await expect(apply).toBeVisible({ timeout: 60_000 });
    expect(readFileSync(appJson, "utf8")).toBe(APP_JSON);
    await page.screenshot({ path: `${SHOTS}/5-approval-card.png` });

    await apply.click();
    await expect(page.getByText(/Setup tool result: .*written/)).toBeVisible({ timeout: 30_000 });
    expect(readFileSync(appJson, "utf8")).toContain("com.example.demo");
    await expect(apply).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/6-written.png` });
  } finally {
    await workspace.cleanup();
  }
});
