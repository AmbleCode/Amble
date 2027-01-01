import net from "node:net";
import { expect, test } from "../support/fixtures";
import { seedWorkspace } from "../support/helpers/seed-client";
import { getServerId } from "../support/helpers/server-id";
import { waitForWorkspaceTabsVisible } from "../support/helpers/workspace-tabs";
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

async function unusedPort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const port = (server.address() as net.AddressInfo).port;
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
  return port;
}

test("the Mobile script keeps its loading preview selected across the first split", async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1600, height: 1000 });
  const backendPort = await unusedPort();
  const mobilePort = await unusedPort();
  const workspace = await seedWorkspace({
    repoPrefix: "mobile-script-preview-",
    repo: {
      files: [
        {
          path: "preview.cjs",
          content: `console.log('BUILDING_PREVIEW'); setTimeout(()=>require('node:http').createServer((req,res)=>res.end('<h1>Mobile script preview</h1>')).listen(Number(process.argv[2]), '127.0.0.1'), Number(process.argv[3] ?? 0));`,
        },
      ],
      paseoConfig: {
        scripts: {
          backend: {
            type: "service",
            command: `node preview.cjs ${backendPort}`,
            port: backendPort,
          },
          mobile: {
            type: "service",
            command: `node preview.cjs ${mobilePort} 15000`,
            port: mobilePort,
          },
        },
      },
    },
  });
  try {
    await page.goto(buildHostWorkspaceRoute(getServerId(), workspace.workspaceId));
    await waitForWorkspaceTabsVisible(page);
    await page.getByTestId("workspace-scripts-button").click();
    await page.getByTestId("workspace-command-choice-mobile").click();
    await page.getByTestId("workspace-run-command").click();
    await expect(page.getByTestId("preview-starting").filter({ visible: true })).toBeVisible({
      timeout: 5_000,
    });
    const browser = page
      .locator('[data-testid^="workspace-tab-browser_"]')
      .filter({ visible: true });
    await expect(browser).toHaveCount(1);
    await expect(browser).toHaveAttribute("aria-selected", "true");
    await expect
      .poll(async () => {
        const scripts =
          (await workspace.client.listWorkspaceScripts(workspace.workspaceId)).scripts ?? [];
        return scripts.filter((script) => script.terminalId).length;
      })
      .toBe(2);
    const scripts = (await workspace.client.listWorkspaceScripts(workspace.workspaceId)).scripts!;
    const row = browser.locator('xpath=ancestor::*[@data-testid="workspace-tabs-row"]').first();
    for (const script of scripts.filter((entry) => entry.terminalId))
      await expect(row.getByTestId(`workspace-tab-terminal_${script.terminalId}`)).toBeVisible();
    await expect(browser).toHaveAttribute("aria-selected", "true");
    await page.screenshot({ path: testInfo.outputPath("mobile-script-loading-desktop.png") });
    await expect(page.getByTestId("preview-starting").filter({ visible: true })).toHaveCount(0, {
      timeout: 30_000,
    });
    await expect(browser).toHaveCount(1);
    await expect(browser).toHaveAttribute("aria-selected", "true");
  } finally {
    await workspace.cleanup();
  }
});
