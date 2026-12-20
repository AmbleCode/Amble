import { expect, test } from "../support/fixtures";
import { gotoWorkspace } from "../support/helpers/launcher";
import { seedWorkspace } from "../support/helpers/seed-client";

test.use({
  e2eDaemonConfig: {
    version: 1,
    pluginsEnabled: false,
    daemon: { mcp: { enabled: false, injectIntoAgents: false }, browserTools: { enabled: false } },
    agents: {
      providers: Object.fromEntries(
        ["claude", "codex", "copilot", "opencode", "pi", "omp"].map((provider) => [
          provider,
          { enabled: false },
        ]),
      ),
      metadataGeneration: { providers: [] },
    },
  },
});

test("Preview in the New tab menu opens the chooser without starting a service", async ({
  page,
}, testInfo) => {
  const workspace = await seedWorkspace({
    repoPrefix: "preview-chooser-",
    repo: {
      paseoConfig: {
        scripts: Object.fromEntries(
          ["preview", "admin"].map((name) => [
            name,
            {
              type: "service",
              command:
                "node -e \"console.log('Preview should wait for Start'); setInterval(() => {}, 1000)\"",
            },
          ]),
        ),
      },
    },
  });
  try {
    await gotoWorkspace(page, workspace.workspaceId);
    await page.getByTestId("workspace-new-tab-button").filter({ visible: true }).first().click();
    await page.getByTestId("workspace-new-tab-menu-native-preview").click();
    await expect(page.getByTestId("preview-start-panel")).toBeVisible();
    await expect(page.getByRole("button", { name: "Start preview", exact: true })).toBeEnabled();
    await page.getByTestId("preview-start-script-trigger").click();
    await page.getByRole("button", { name: "admin", exact: true }).click();
    await expect(page.getByTestId("preview-start-script-trigger")).toContainText("admin");
    await page.getByRole("button", { name: "Native", exact: true }).click();
    await expect(page.getByTestId("unified-preview-native")).toBeVisible();
    await page.getByRole("button", { name: "Script", exact: true }).click();
    await expect(page.getByTestId("preview-start-panel")).toBeVisible();
    await expect(page.getByTestId("preview-start-script-trigger")).toContainText("admin");
    const scripts = await workspace.client.listWorkspaceScripts(workspace.workspaceId);
    expect(scripts.scripts).toHaveLength(2);
    for (const script of scripts.scripts ?? []) {
      expect(script.lifecycle).toBe("stopped");
      expect(script.terminalId).toBeNull();
    }
    await page.screenshot({ path: testInfo.outputPath("preview-chooser.png") });
  } finally {
    await workspace.cleanup();
  }
});
