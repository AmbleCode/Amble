import { expect, test } from "../support/fixtures";
import { seedWorkspace } from "../support/helpers/seed-client";
import { getTerminalBufferText } from "../support/helpers/terminal-perf";
import { getServerId } from "../support/helpers/server-id";
import { buildHostWorkspaceRoute } from "../../src/utils/host-routes";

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

test("compact App launch shows the frontend terminal while services are starting", async ({
  page,
}, testInfo) => {
  const workspace = await seedWorkspace({
    repoPrefix: "mobile-preview-terminal-",
    repo: {
      paseoConfig: {
        scripts: {
          preview: {
            type: "service",
            command:
              "node -e \"console.log('Building frontend...'); setInterval(() => console.log('Preparing frontend...'), 1000)\"",
          },
          backend: {
            type: "service",
            command: "node -e \"console.log('Starting backend...'); setInterval(() => {}, 1000)\"",
          },
        },
      },
    },
  });
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(buildHostWorkspaceRoute(getServerId(), workspace.workspaceId));
    await expect(page.getByRole("tab", { name: "App", exact: true })).toBeEnabled({
      timeout: 30_000,
    });
    await page.getByRole("tab", { name: "App", exact: true }).click();
    await expect(page.getByTestId("terminal-surface").filter({ visible: true })).toBeVisible();
    await expect.poll(() => getTerminalBufferText(page)).toContain("Building frontend...");
    const scripts = await workspace.client.listWorkspaceScripts(workspace.workspaceId);
    const frontend = scripts.scripts?.find((script) => script.scriptName === "preview");
    expect(frontend?.terminalId).toBeTruthy();
    expect(await getTerminalBufferText(page)).not.toContain("Starting backend...");
    await expect(page.getByTestId("mobile-nav-app")).toContainText("Opening");
    await page.screenshot({ path: testInfo.outputPath("frontend-startup-phone.png") });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      390,
    );
    await page.setViewportSize({ width: 320, height: 700 });
    await expect.poll(() => getTerminalBufferText(page)).toContain("Preparing frontend...");
    await page.screenshot({ path: testInfo.outputPath("frontend-startup-narrow.png") });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );

    await page.getByRole("tab", { name: "Agent", exact: true }).click();
    await expect(page.getByTestId("mobile-nav-app")).toContainText("App");
    await expect(page.getByTestId("terminal-surface").filter({ visible: true })).toHaveCount(0);
  } finally {
    await workspace.cleanup();
  }
});
