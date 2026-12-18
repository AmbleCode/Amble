import type { Page } from "@playwright/test";
import { expect, test } from "../support/fixtures";
import { seedWorkspace } from "../support/helpers/seed-client";
import { waitForWorkspaceTabsVisible } from "../support/helpers/workspace-tabs";
import { getServerId } from "../support/helpers/server-id";
import { buildHostWorkspaceRoute } from "../../src/utils/host-routes";

// The header's script starts with its output open, so only a closed one is clicked.
async function openScriptOutput(page: Page, name: string) {
  const toggle = page.getByTestId(`script-output-toggle-${name}`);
  await expect(toggle).toBeVisible({ timeout: 30000 });
  if ((await toggle.getAttribute("aria-label"))?.startsWith("Show")) await toggle.click();
}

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

test("header selects a command without running it, then runs it through the main button", async ({
  page,
}, testInfo) => {
  const workspace = await seedWorkspace({
    repoPrefix: "amble-header-command-",
    repo: {
      paseoConfig: {
        scripts: {
          preview: {
            type: "service",
            command: "node -e \"console.error('PREVIEW_TEST_FAILURE'); process.exit(23)\"",
          },
          check: { type: "script", command: "node -e \"console.log('HEADER_COMMAND_OK')\"" },
        },
      },
    },
  });
  try {
    await page.goto(buildHostWorkspaceRoute(getServerId(), workspace.workspaceId));
    await waitForWorkspaceTabsVisible(page);
    const main = page.getByTestId("workspace-run-command");
    const arrow = page.getByRole("button", { name: "Choose app command" });
    await expect(main).toHaveAccessibleName("Open app: preview");
    await expect(page.getByTestId("workspace-preview-picker")).toHaveCount(0);
    await page.getByTestId("workspace-header-menu-trigger").click();
    await page.getByTestId("workspace-header-previews").click();
    const previews = page.getByTestId("workspace-preview-picker-sheet");
    await expect(previews).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(previews).not.toBeVisible();
    await arrow.click();
    await expect(page.getByTestId("workspace-command-choice-preview")).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await page.getByTestId("workspace-command-choice-check").click();
    await expect(page.getByTestId("workspace-scripts-menu")).not.toBeVisible();
    await expect(main).toHaveAccessibleName("Run command: check");
    await arrow.click();
    await expect(page.getByTestId("script-output-check")).not.toBeVisible();
    await page.keyboard.press("Escape");
    await main.click();
    await expect(main).toBeEnabled();
    await arrow.click();
    // Retained output is a disclosure that rests closed, showing its last line.
    await openScriptOutput(page, "check");
    await expect(page.getByTestId("script-output-check")).toContainText("HEADER_COMMAND_OK", {
      timeout: 30000,
    });
    await page.screenshot({ path: testInfo.outputPath("header-command-menu.png") });
    await page.getByTestId("workspace-command-choice-preview").click();
    await main.click();
    await expect(main).toBeEnabled({ timeout: 30000 });
    await arrow.click();
    await openScriptOutput(page, "preview");
    await expect(page.getByTestId("script-output-preview")).toContainText("PREVIEW_TEST_FAILURE", {
      timeout: 30000,
    });
    await expect(page.getByTestId("workspace-scripts-start-preview")).toBeEnabled();
  } finally {
    await workspace.cleanup();
  }
});
