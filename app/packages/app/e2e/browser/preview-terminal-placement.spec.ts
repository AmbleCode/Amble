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

test("preview and startup output share a tab row with the site selected", async ({
  page,
}, testInfo) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1600, height: 1000 });
  const backendPort = await unusedPort();
  const appPort = await unusedPort();
  const workspace = await seedWorkspace({
    repoPrefix: "amble-preview-terminals-",
    repo: {
      files: [
        {
          path: "preview.cjs",
          content: `console.log('BUILDING_PREVIEW'); setTimeout(()=>require('node:http').createServer((req,res)=>res.end('<h1>Preview terminal layout</h1>')).listen(Number(process.argv[2]), '127.0.0.1', ()=>console.log('PREVIEW_READY')), Number(process.argv[3] ?? 0));`,
        },
      ],
      paseoConfig: {
        scripts: {
          backend: {
            type: "service",
            command: `node preview.cjs ${backendPort}`,
            port: backendPort,
          },
          preview: { type: "service", command: `node preview.cjs ${appPort} 15000`, port: appPort },
        },
      },
    },
  });
  try {
    await page.goto(buildHostWorkspaceRoute(getServerId(), workspace.workspaceId));
    await waitForWorkspaceTabsVisible(page);
    // A workspace opens on a blank New tab, which the preview would replace. Start the chat the
    // preview sits beside.
    await page.getByTestId("workspace-new-tab-agent").filter({ visible: true }).first().click();
    await page.getByTestId("workspace-header-menu-trigger").click();
    await page.getByTestId("workspace-header-previews").click();
    await page.getByRole("button", { name: "Development", exact: true }).click();
    await page.getByRole("button", { name: "Run set", exact: true }).click();
    await expect(page.getByTestId("preview-starting").filter({ visible: true })).toBeVisible({
      timeout: 5_000,
    });
    await expect(page.getByTestId("workspace-preview-picker-sheet")).not.toBeVisible({
      timeout: 5_000,
    });
    const loadingTabs = page
      .locator('[data-testid^="workspace-tab-browser_"]')
      .filter({ visible: true });
    await expect(loadingTabs).toHaveCount(2);
    // The preview opens as an ordinary tab beside the chat's tab, with no split, before any
    // healthy app document exists.
    const previewRow = loadingTabs
      .first()
      .locator('xpath=ancestor::*[@data-testid="workspace-tabs-row"]')
      .first();
    const conversationTab = page
      .locator('[data-testid^="workspace-tab-draft_"], [data-testid^="workspace-tab-agent_"]')
      .filter({ visible: true })
      .first();
    await expect(conversationTab).toBeVisible();
    const conversationRow = conversationTab
      .locator('xpath=ancestor::*[@data-testid="workspace-tabs-row"]')
      .first();
    const previewBounds = await previewRow.boundingBox();
    const conversationBounds = await conversationRow.boundingBox();
    expect(previewBounds).not.toBeNull();
    expect(conversationBounds).not.toBeNull();
    expect(previewBounds).toEqual(conversationBounds);
    await expect(page.getByTestId("workspace-tabs-row").filter({ visible: true })).toHaveCount(1);
    await page.screenshot({ path: testInfo.outputPath("desktop-preview-loading.png") });
    const startingScripts = (await workspace.client.listWorkspaceScripts(workspace.workspaceId))
      .scripts!;
    expect(startingScripts.find((entry) => entry.scriptName === "preview")?.health).not.toBe(
      "healthy",
    );
    await expect(page.getByTestId("preview-starting").filter({ visible: true })).toHaveCount(0, {
      timeout: 30_000,
    });
    const scripts = (await workspace.client.listWorkspaceScripts(workspace.workspaceId)).scripts!;
    const preview = scripts.find((entry) => entry.scriptName === "preview")!;
    const backend = scripts.find((entry) => entry.scriptName === "backend")!;
    const frontendTab = page
      .getByTestId(`workspace-tab-terminal_${preview.terminalId}`)
      .filter({ visible: true })
      .first();
    const backendTab = page
      .getByTestId(`workspace-tab-terminal_${backend.terminalId}`)
      .filter({ visible: true })
      .first();
    await expect(frontendTab).toHaveAttribute("aria-selected", "false");
    await expect(backendTab).toBeVisible();
    const terminal = page.getByTestId("terminal-surface").filter({ visible: true }).first();
    await expect(terminal).not.toBeVisible();
    const browserTabs = page
      .locator('[data-testid^="workspace-tab-browser_"]')
      .filter({ visible: true });
    await expect(browserTabs).toHaveCount(2);
    const startupRow = frontendTab
      .locator('xpath=ancestor::*[@data-testid="workspace-tabs-row"]')
      .first();
    await expect(startupRow.locator('[data-testid^="workspace-tab-browser_"]')).toHaveCount(2);
    await expect(
      startupRow.getByTestId(`workspace-tab-terminal_${backend.terminalId}`),
    ).toBeVisible();
    for (const view of await browserTabs.all()) {
      await view.click({ position: { x: 12, y: 13 } });
      await expect(view).toHaveAttribute("aria-selected", "true");
      await expect(frontendTab).toHaveAttribute("aria-selected", "false");
      await expect(backendTab).toHaveAttribute("aria-selected", "false");
      await expect(terminal).not.toBeVisible();
    }
    await page.screenshot({ path: testInfo.outputPath("desktop-preview-tabs.png") });
    await backendTab.click({ position: { x: 12, y: 13 } });
    await expect(backendTab).toHaveAttribute("aria-selected", "true");
    await expect(terminal).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(page.getByTestId("workspace-tab-switcher-trigger")).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("compact-preview.png") });
    await page.setViewportSize({ width: 1600, height: 1000 });
    await expect(backendTab).toHaveAttribute("aria-selected", "true");
  } finally {
    await workspace.cleanup();
  }
});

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
