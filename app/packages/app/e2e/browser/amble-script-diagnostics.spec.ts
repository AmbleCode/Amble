import { writeFile } from "node:fs/promises";
import path from "node:path";
import type { Page } from "@playwright/test";
import { expect, test } from "../support/fixtures";
import { seedWorkspace } from "../support/helpers/seed-client";
import {
  openWorkspaceScriptsMenu,
  startWorkspaceScriptFromMenu,
} from "../support/helpers/workspace-setup";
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

test("failed service output remains visible and a retry replaces it", async ({ page }) => {
  const workspace = await seedWorkspace({
    repoPrefix: "amble-script-output-",
    repo: {
      paseoConfig: { scripts: { broken: { type: "service", command: "node failure.mjs" } } },
    },
  });
  try {
    const filename = path.join(workspace.repoPath, "failure.mjs");
    await writeFile(filename, 'console.error("FIRST_FAILURE"); process.exit(23);');
    await page.goto(buildHostWorkspaceRoute(getServerId(), workspace.workspaceId));
    await waitForWorkspaceTabsVisible(page);
    await openWorkspaceScriptsMenu(page);
    await startWorkspaceScriptFromMenu(page, "broken");
    // Retained output is a disclosure that rests closed, showing its last line.
    await openScriptOutput(page, "broken");
    await expect(page.getByTestId("script-output-broken")).toContainText("FIRST_FAILURE", {
      timeout: 30000,
    });
    await expect(page.getByTestId("workspace-scripts-item-broken")).toContainText("exit 23");
    await writeFile(filename, 'console.error("SECOND_FAILURE"); process.exit(24);');
    await startWorkspaceScriptFromMenu(page, "broken");
    // A new exit closes the disclosure again, so open it once the retry has exited.
    await expect(page.getByTestId("workspace-scripts-item-broken")).toContainText("exit 24", {
      timeout: 30000,
    });
    await openScriptOutput(page, "broken");
    await expect(page.getByTestId("script-output-broken")).toContainText("SECOND_FAILURE", {
      timeout: 30000,
    });
    await expect(page.getByTestId("script-output-broken")).not.toContainText("FIRST_FAILURE");
    await expect(page.getByTestId("workspace-scripts-item-broken")).toContainText("exit 24");
  } finally {
    await workspace.cleanup();
  }
});
