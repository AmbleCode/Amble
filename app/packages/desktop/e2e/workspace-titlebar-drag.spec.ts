import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { _electron as electron, type ElectronApplication, type Locator } from "playwright";
import { test as browserTest, expect } from "../../app/e2e/support/fixtures";
import { buildHostAgentDetailRoute } from "../../app/src/utils/host-routes";

// Browser CSS assertions cannot verify Electron's native drag-region collection.
// Query Windows hit testing without moving the pointer or the user's windows.
const HTCLIENT = 1;
const HTCAPTION = 2;
const test = browserTest.extend<{ electronApp: ElectronApplication }>({
  electronApp: async ({ browserName }, provide) => {
    void browserName;
    const userData = await mkdtemp(path.join(os.tmpdir(), "amble-titlebar-drag-"));
    const env = { ...process.env };
    delete env.ELECTRON_RUN_AS_NODE;
    const app = await electron.launch({
      args: [path.join(__dirname, "fixtures/titlebar-drag.cjs"), userData],
      env,
    });
    try {
      await provide(app);
    } finally {
      await app.close();
      await rm(userData, { recursive: true, force: true });
    }
  },
  page: async ({ electronApp }, provide) => {
    const page = await electronApp.firstWindow();
    await page.route(/:(6767|6768)\b/, (route) => route.abort());
    await page.routeWebSocket(/:(6767|6768)\b/, (socket) => socket.close());
    await provide(page);
  },
});

test.skip(process.platform !== "win32", "Native Windows WM_NCHITTEST regression");

async function hitTest(handle: string, x: number, y: number): Promise<number> {
  const result = await promisify(execFile)(
    "powershell.exe",
    [
      "-NoProfile",
      "-File",
      path.join(__dirname, "fixtures/titlebar-hit-test.ps1"),
      handle,
      String(Math.round(x)),
      String(Math.round(y)),
    ],
    { windowsHide: true },
  );
  return Number(result.stdout.trim());
}

async function hitTestElement(handle: string, element: Locator): Promise<number> {
  const rect = await element.boundingBox();
  if (!rect) throw new Error("Hit-test target has no bounds");
  return hitTest(handle, rect.x + rect.width / 2, rect.y + rect.height / 2);
}

test("detached panel windows expose a native caption above their interactive tabs", async ({
  page,
  withWorkspace,
  electronApp,
  e2eWorkerClient,
}, testInfo) => {
  test.setTimeout(150_000);
  const workspace = await withWorkspace({ prefix: "detached-titlebar-" });
  const agent = await e2eWorkerClient.createAgent({
    provider: "mock",
    cwd: workspace.repoPath,
    workspaceId: workspace.workspaceId,
    title: "Detached conversation with a long panel title",
  });
  await page.addInitScript(
    ({ serverId, workspaceId, agentId }) => {
      const token = "123e4567-e89b-42d3-a456-426614174000";
      localStorage.setItem(
        `amble.detached-tab.v1:${token}`,
        JSON.stringify({
          serverId,
          workspaceId,
          tab: {
            tabId: `agent_${agentId}`,
            target: { kind: "agent", agentId },
            createdAt: Date.now(),
          },
          browser: null,
          fileDraft: null,
        }),
      );
      window.ambleDesktop = {
        platform: "win32",
        windowChromeMode: "custom-windows",
        events: { on: () => () => undefined },
        invoke: async (command) => {
          if (command === "start_desktop_daemon") throw new Error("Unexpected daemon startup");
          if (command === "get_desktop_settings")
            return { daemon: { manageBuiltInDaemon: true, keepRunningAfterQuit: true } };
          return null;
        },
        window: {
          detachedTabToken: token,
          openDetachedTab: async () => {
            throw new Error("Native hit testing must not open another window");
          },
          getCurrentWindow: () => ({
            isFullscreen: async () => false,
            isMaximized: async () => false,
            onResized: async () => () => undefined,
          }),
        },
      };
    },
    { serverId: process.env.E2E_SERVER_ID!, workspaceId: workspace.workspaceId, agentId: agent.id },
  );
  await page.goto(
    `http://localhost:${process.env.E2E_METRO_PORT}${buildHostAgentDetailRoute(process.env.E2E_SERVER_ID!, agent.id, workspace.workspaceId)}`,
  );
  const titlebar = page.getByTestId("detached-panels-titlebar");
  const tab = page.getByTestId(`workspace-tab-agent_${agent.id}`).filter({ visible: true }).first();
  await expect(titlebar).toBeVisible();
  await expect(tab).toBeVisible();
  const reattach = titlebar.getByRole("button", { name: "Reattach", exact: true });
  await expect(reattach).toBeVisible();
  await expect(page.getByTestId("reattach-panels")).toHaveCount(1);
  const win = await electronApp.browserWindow(page);
  const handle = await win.evaluate((window) =>
    window.getNativeWindowHandle().readBigUInt64LE().toString(),
  );
  for (const width of [1000, 390]) {
    await win.evaluate((window, value) => window.setSize(value, 800), width);
    await page.setViewportSize({ width, height: 800 });
    const space = page.getByTestId("detached-panels-drag-space");
    await expect.poll(() => hitTestElement(handle, space)).toBe(HTCAPTION);
    expect(await hitTestElement(handle, reattach)).toBe(HTCLIENT);
    for (const control of await page
      .getByTestId("desktop-window-controls")
      .getByRole("button")
      .all())
      expect(await hitTestElement(handle, control)).toBe(HTCLIENT);
    const composer = page
      .locator("textarea[data-composer-input]")
      .filter({ visible: true })
      .first();
    await expect(composer).toBeVisible();
    expect(await hitTestElement(handle, composer)).toBe(HTCLIENT);
    if (width === 1000) {
      expect(await hitTestElement(handle, tab)).toBe(HTCLIENT);
      await tab.click({ button: "right" });
      await expect(
        page.getByRole("menuitem", { name: "Move to new window", exact: true }).locator("svg"),
      ).toBeVisible();
      await expect(page.locator('[data-menu-surface="true"]')).toHaveCSS("opacity", "1");
      await page.screenshot({ path: testInfo.outputPath("detached-native-menu.png") });
      await page.keyboard.press("Escape");
      await expect(
        page.getByRole("menuitem", { name: "Move to new window", exact: true }),
      ).toHaveCount(0);
    }
    await page.screenshot({ path: testInfo.outputPath(`detached-native-${width}.png`) });
  }
});

test("clipped scrolling controls do not cancel titlebar dragging", async ({
  page,
  electronApp,
}) => {
  const html = await readFile(path.join(__dirname, "../../app/public/index.html"), "utf8");
  await page.setContent(
    html.replace(
      '<div id="root"></div>',
      `
    <header style="height:36px;position:relative;-webkit-app-region:drag">
      <div data-titlebar-drag-region="true"></div>
      Workspace name
      <button id="menu" style="float:right">Menu</button>
    </header>
    <main style="height:300px;overflow:auto">
      <button id="scrolled-action" style="width:100%;height:64px">Chat action</button>
      <div style="height:1000px">Chat content</div>
    </main>
  `,
    ),
  );
  const win = await electronApp.browserWindow(page);
  const handle = await win.evaluate((window) =>
    window.getNativeWindowHandle().readBigUInt64LE().toString(),
  );
  await expect.poll(() => hitTest(handle, 200, 18)).toBe(HTCAPTION);
  expect(await hitTestElement(handle, page.locator("#menu"))).toBe(HTCLIENT);
  await page.locator("main").evaluate((element) => {
    element.scrollTop = 64;
  });
  // The button's layout rectangle overlaps the titlebar, but the scrollport clips it.
  expect((await page.locator("#scrolled-action").boundingBox())!.y).toBeLessThan(0);
  await page.evaluate(async () => {
    await new Promise<number>((resolve) => requestAnimationFrame(resolve));
    await new Promise<number>((resolve) => requestAnimationFrame(resolve));
  });
  await expect.poll(() => hitTest(handle, 200, 18)).toBe(HTCAPTION);
  // A real overlay must still accept clicks over the same drag region.
  await page.evaluate(() => {
    const root = document.createElement("div");
    root.id = "overlay-root";
    root.innerHTML =
      '<button style="position:fixed;left:150px;top:8px;width:100px;height:25px">Menu item</button>';
    document.body.appendChild(root);
  });
  await expect.poll(() => hitTest(handle, 200, 18)).toBe(HTCLIENT);
  await page.locator("#overlay-root").evaluate((element) => element.remove());
  await expect.poll(() => hitTest(handle, 200, 18)).toBe(HTCAPTION);
  for (const [mount, attribute, label] of [
    ["overlay-root", "", "Toast action"],
    ["floating-panel", "data-window-overlay-host", "Popover action"],
    ["floating-control", "data-window-no-drag", "Explorer toggle"],
    ["window-control", "data-titlebar-controls", "Sidebar toggle"],
  ]) {
    await page.evaluate(
      (overlay) => {
        const root = document.createElement("div");
        root.id = overlay.mount;
        const button = document.createElement("button");
        button.textContent = overlay.label;
        if (overlay.attribute === "data-window-overlay-host")
          root.setAttribute(overlay.attribute, "");
        else if (overlay.attribute) button.setAttribute(overlay.attribute, "");
        button.style.cssText = "position:fixed;left:150px;top:8px;width:100px;height:25px";
        button.addEventListener("click", () => button.remove());
        root.appendChild(button);
        document.body.appendChild(root);
      },
      { mount, attribute, label },
    );
    await expect.poll(() => hitTest(handle, 200, 18)).toBe(HTCLIENT);
    expect(await hitTest(handle, 280, 18)).toBe(HTCAPTION);
    const button = page.getByRole("button", { name: label });
    await button.click();
    await expect(button).toHaveCount(0);
    await page.locator(`#${mount}`).evaluate((element) => element.remove());
    await expect.poll(() => hitTest(handle, 200, 18)).toBe(HTCAPTION);
  }
});

test("a parked browser leaves the native header draggable", async ({ page, electronApp }) => {
  const html = await readFile(path.join(__dirname, "../../app/public/index.html"), "utf8");
  await page.setContent(
    html.replace(
      '<div id="root"></div>',
      `
    <header style="height:36px;position:relative;-webkit-app-region:drag">
      <button id="header-action">Menu</button>
    </header>
    <div tabindex="-1" aria-hidden="true" inert
      style="position:fixed;top:0;left:0;width:1px;height:1px;overflow:hidden;pointer-events:none">
      <webview src="about:blank"
        style="display:inline-flex;position:absolute;top:0;left:0;width:1280px;height:800px">
      </webview>
    </div>
  `,
    ),
  );

  await page.waitForFunction(() => {
    const guest = document.querySelector<HTMLElement & { getWebContentsId(): number }>("webview");
    try {
      return Boolean(guest?.getWebContentsId());
    } catch {
      return false;
    }
  });

  const win = await electronApp.browserWindow(page);
  const handle = await win.evaluate((window) =>
    window.getNativeWindowHandle().readBigUInt64LE().toString(),
  );
  for (const width of [1000, 390]) {
    await win.evaluate((window, value) => window.setSize(value, 800), width);
    await page.setViewportSize({ width, height: 800 });
    await expect.poll(() => hitTest(handle, width / 2, 18)).toBe(HTCAPTION);
    expect(await hitTestElement(handle, page.locator("#header-action"))).toBe(HTCLIENT);
  }
});

test("workspace name, empty toolbar and buttons retain their native hit areas", async ({
  page,
  withWorkspace,
  electronApp,
  e2eWorkerClient,
}, testInfo) => {
  test.setTimeout(150_000);
  await page.addInitScript(() => {
    window.ambleDesktop = {
      platform: "win32",
      events: { on: () => () => {} },
      invoke: async (command: string) => {
        if (command === "get_desktop_settings") {
          return {
            releaseChannel: "stable",
            daemon: { manageBuiltInDaemon: true, keepRunningAfterQuit: true },
          };
        }
        return null;
      },
    };
  });
  const workspace = await withWorkspace({ prefix: "titlebar-drag-" });
  const agent = await e2eWorkerClient.createAgent({
    provider: "mock",
    cwd: workspace.repoPath,
    workspaceId: workspace.workspaceId,
    title: "Match section padding and model options formatting to image",
    modeId: "load-test",
    model: "ten-second-stream",
  });
  for (let index = 0; index < 8; index += 1) {
    await e2eWorkerClient.createAgent({
      provider: "mock",
      cwd: workspace.repoPath,
      workspaceId: workspace.workspaceId,
      title: `Chat ${index + 1}: Review navigation and preserve my draft`,
    });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(
    `http://localhost:${process.env.E2E_METRO_PORT}${buildHostAgentDetailRoute(process.env.E2E_SERVER_ID!, agent.id, workspace.workspaceId)}`,
  );
  const title = page.getByTestId("workspace-header-title");
  await expect(title).toBeVisible();
  // New workspaces retain Explorer hidden until explicitly opened.
  const explorerToggle = page
    .getByTestId("workspace-explorer-toggle")
    .filter({ visible: true })
    .first();
  await expect(explorerToggle).toHaveAttribute("aria-expanded", "false");
  await explorerToggle.click();
  await expect(
    page.getByTestId("workspace-explorer-sidebar").getByTestId("workspace-tabs-row"),
  ).toBeVisible();
  const win = await electronApp.browserWindow(page);
  const handle = await win.evaluate((window) =>
    window.getNativeWindowHandle().readBigUInt64LE().toString(),
  );
  await expect.poll(() => hitTestElement(handle, title)).toBe(HTCAPTION);
  // Nine bounded tabs overflow the narrow desktop layout.
  await win.evaluate((window) => window.setSize(900, 800));
  await page.setViewportSize({ width: 900, height: 800 });
  const tabs = page.getByTestId("workspace-tabs-row").filter({ visible: true }).first();
  const chats = tabs.locator('[data-testid^="workspace-tab-agent_"]');
  await expect(chats).toHaveCount(9);
  await expect(tabs).toHaveCSS("height", "36px");
  // The tab strip hides its scrollbar, so there is no native thumb to hit-test or drag.
  // Keep the first chat as the active tab and check it stays an interactive client area.
  await chats.first().click({ position: { x: 12, y: 13 } });
  await expect(chats.first()).toHaveAttribute("aria-selected", "true");
  await expect(chats.first()).toBeInViewport({ ratio: 1 });
  await expect.poll(() => hitTestElement(handle, chats.first())).toBe(HTCLIENT);
  // Restore the original wide geometry before the existing Explorer/header/control checks.
  await win.evaluate((window) => window.setSize(1280, 800));
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect.poll(() => hitTestElement(handle, title)).toBe(HTCAPTION);
  const explorerRail = page
    .getByTestId("workspace-explorer-sidebar")
    .getByTestId("workspace-tabs-row");
  await expect(explorerRail).toBeVisible();
  // The row's bottom edge was a client area only where Amble's rail reserved scrollbar space.
  // The row has no scrollbar; a tab in it must still be an interactive client area.
  await expect
    .poll(() =>
      hitTestElement(handle, explorerRail.locator('[data-testid^="workspace-tab-"]').first()),
    )
    .toBe(HTCLIENT);
  expect(await hitTestElement(handle, page.getByTestId("sidebar-close"))).toBe(HTCLIENT);
  const windowControls = page.getByTestId("desktop-window-controls").getByRole("button");
  await expect(windowControls).toHaveCount(3);
  for (const control of await windowControls.all()) {
    expect(await hitTestElement(handle, control)).toBe(HTCLIENT);
  }
  await page.getByTestId("sidebar-close").click();
  const sidebarToggle = page.getByTestId("menu-button");
  await expect(sidebarToggle).toHaveAttribute("aria-expanded", "false");
  expect(await hitTestElement(handle, sidebarToggle)).toBe(HTCLIENT);
  await expect.poll(() => hitTestElement(handle, title)).toBe(HTCAPTION);
  const row = page.getByTestId("screen-header-drag-row");
  const bounds = await row.boundingBox();
  expect(await hitTest(handle, bounds!.x + bounds!.width / 2, bounds!.y + bounds!.height - 6)).toBe(
    HTCAPTION,
  );
  await page.screenshot({ path: testInfo.outputPath("desktop.png") });
  await page.setViewportSize({ width: 900, height: 800 });
  await expect.poll(() => hitTestElement(handle, title)).toBe(HTCAPTION);
  await page.screenshot({ path: testInfo.outputPath("compact-desktop.png") });
  await win.evaluate((window) => window.maximize());
  await expect.poll(() => win.evaluate((window) => window.isMaximized())).toBe(true);
  await expect.poll(() => hitTestElement(handle, title)).toBe(HTCAPTION);

  await win.evaluate((window) => window.unmaximize());
  await win.evaluate((window) => window.setSize(1280, 800));
  await page.setViewportSize({ width: 1280, height: 800 });
  // Open Settings through the sidebar: a cold load of the route restores the workspace here.
  await page.getByTestId("menu-button").filter({ visible: true }).click();
  await page.getByTestId("sidebar-settings").filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/settings\/general$/);
  for (const width of [1280, 390]) {
    await win.evaluate((window, value) => window.setSize(value, 800), width);
    await page.setViewportSize({ width, height: 800 });
    const back = page.getByTestId(
      width === 390 ? "header-back-button" : "settings-back-to-workspace",
    );
    await expect(back).toBeVisible();
    const header =
      width === 390
        ? page.getByTestId("compact-screen-header")
        : page.getByTestId("settings-detail-pane").getByTestId("screen-header-drag-row");
    await expect(header).toBeVisible();
    await expect.poll(() => hitTestElement(handle, header)).toBe(HTCAPTION);
    expect(await hitTestElement(handle, back)).toBe(HTCLIENT);
  }
});
