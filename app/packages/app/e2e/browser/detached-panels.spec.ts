import { test, expect, type Page } from "../support/fixtures";
import { runWorkspaceAction } from "../support/helpers/workspace-actions";
import { buildHostWorkspaceRoute } from "../../src/utils/host-routes";

// Substitute only Electron's window IPC. The real app, stores, draft persistence,
// BroadcastChannel handoff, host connection and workspace panels run unchanged.
async function installWindowBridge(
  page: Page,
  detachedToken: string | null,
  hostPlatform: "win32" | "darwin",
) {
  await page.addInitScript(
    ({ token, platform }) => {
      const eventName = "detached-panels-test-event";
      const invokeWindow = (action: string, value?: unknown) =>
        (
          window as unknown as {
            panelWindowAction: (action: string, value: unknown) => Promise<void>;
          }
        ).panelWindowAction(action, value);
      window.ambleDesktop = {
        platform,
        windowChromeMode: platform === "win32" ? "custom-windows" : "native-mac",
        invoke: async (command) => {
          if (command === "get_desktop_settings")
            return {
              releaseChannel: "stable",
              updates: { automaticDownload: false },
              notifications: { playSound: false },
              daemon: { manageBuiltInDaemon: Boolean(token), keepRunningAfterQuit: true },
              interfaceZoom: 100,
            };
          if (command === "start_desktop_daemon") await invokeWindow("unexpected-daemon-start");
          return null;
        },
        events: {
          on: (name, handler) => {
            const listener = (event: Event) => {
              const detail = (event as CustomEvent<{ name: string; value: unknown }>).detail;
              if (detail.name === name) handler(detail.value);
            };
            window.addEventListener(eventName, listener);
            return () => window.removeEventListener(eventName, listener);
          },
        },
        window: {
          detachedTabToken: token,
          openDetachedTab: (value) => invokeWindow("detach", value),
          reattachTabs: (value) => invokeWindow("reattach", value),
          cancelDetachedTab: () => invokeWindow("cancel"),
          completeDetachedTab: () => invokeWindow("complete"),
          getCurrentWindow: () => ({
            close: () => invokeWindow("close"),
            minimize: () => invokeWindow("minimize"),
            toggleMaximize: () => invokeWindow("maximize"),
            isFullscreen: async () => false,
            isMaximized: async () => false,
            onResized: async () => () => undefined,
          }),
        },
      };
    },
    { token: detachedToken, platform: hostPlatform },
  );
}

async function expectWindowDragArea(target: Page, platform: "win32" | "darwin") {
  const titlebar = target.getByTestId("detached-panels-titlebar");
  await expect(titlebar).toBeVisible();
  await expect(titlebar).toHaveCSS("-webkit-app-region", "drag");
  const area = await titlebar.boundingBox();
  expect(area!.y).toBe(0);
  expect(area!.height).toBe(36);
  expect(area!.width).toBe(target.viewportSize()!.width);
  const reattach = titlebar.getByRole("button", { name: "Reattach", exact: true });
  await expect(reattach).toBeVisible();
  await expect(target.getByTestId("reattach-panels")).toHaveCount(1);
  await expect(reattach).toHaveCSS("-webkit-app-region", "no-drag");
  await expect(target.getByText("Detached panels", { exact: true })).toHaveCount(0);
  const reattachBounds = (await reattach.boundingBox())!;
  expect(reattachBounds.y).toBeGreaterThanOrEqual(0);
  expect(reattachBounds.y + reattachBounds.height).toBeLessThanOrEqual(area!.height);
  const space = target.getByTestId("detached-panels-drag-space");
  const spaceBounds = (await space.boundingBox())!;
  expect(spaceBounds.width).toBeGreaterThanOrEqual(48);
  expect(spaceBounds.height).toBeGreaterThanOrEqual(32);
  expect(
    await space.evaluate((element) => {
      const bounds = element.getBoundingClientRect();
      return element.contains(
        document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2),
      );
    }),
  ).toBe(true);
  if (platform === "win32") {
    const rail = target.getByTestId("desktop-window-controls");
    const controls = rail.getByRole("button");
    await expect(controls).toHaveCount(3);
    await expect(rail).toHaveCSS("-webkit-app-region", "no-drag");
    expect(spaceBounds.x + spaceBounds.width).toBeLessThanOrEqual(
      (await controls.first().boundingBox())!.x,
    );
  } else {
    expect(reattachBounds.x).toBeGreaterThanOrEqual(78);
  }
}

for (const platform of ["win32", "darwin"] as const) {
  test(`detached ${platform} windows keep only their panels and reattach added tabs and drafts`, async ({
    page,
    withWorkspace,
    e2eWorkerClient,
  }, testInfo) => {
    test.setTimeout(180_000);
    const workspace = await withWorkspace({ prefix: "detached-panels-" });
    const first = await e2eWorkerClient.createAgent({
      provider: "mock",
      cwd: workspace.repoPath,
      workspaceId: workspace.workspaceId,
      title: "Detached conversation",
    });
    const second = await e2eWorkerClient.createAgent({
      provider: "mock",
      cwd: workspace.repoPath,
      workspaceId: workspace.workspaceId,
      title: "Keep in main window",
    });
    let child: Page | null = null;
    let childLoad: Promise<unknown> | null = null;
    const daemonStarts: string[] = [];
    const windowActions: string[] = [];
    const bridge = async (owner: Page, action: string, value: unknown) => {
      if (action === "unexpected-daemon-start") {
        daemonStarts.push(owner === page ? "main" : "detached");
        throw new Error("Unexpected daemon startup");
      }
      if (action === "detach") {
        const request = value as { token: string; route: string };
        child = await page.context().newPage();
        await child.route(/:(6767|6777)\b/, (route) => route.abort());
        await child.routeWebSocket(/:(6767|6777)\b/, (socket) => socket.close());
        const detached = child;
        await child.exposeFunction(
          "panelWindowAction",
          (childAction: string, childValue: unknown) => bridge(detached, childAction, childValue),
        );
        await installWindowBridge(child, request.token, platform);
        childLoad = child.goto(new URL(request.route, page.url()).href);
        await childLoad;
      }
      if (action === "reattach")
        await page.evaluate((returnValue) => {
          window.dispatchEvent(
            new CustomEvent("detached-panels-test-event", {
              detail: { name: "workspace-tabs-reattach", value: returnValue },
            }),
          );
        }, value);
      // Delay native close until the exposed binding's promise has returned.
      if (action === "close")
        setTimeout(() => {
          void owner.close();
        }, 0);
      if (action === "cancel" && owner === page) await child?.close();
      if (action === "minimize" || action === "maximize") windowActions.push(action);
    };
    await page.exposeFunction("panelWindowAction", (action: string, value: unknown) =>
      bridge(page, action, value),
    );
    await installWindowBridge(page, null, platform);
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(buildHostWorkspaceRoute(process.env.E2E_SERVER_ID!, workspace.workspaceId));
    await expect(page.getByTestId("detached-panels-titlebar")).toHaveCount(0);
    const tab = (target: Page, id: string) =>
      target.getByTestId(`workspace-tab-agent_${id}`).filter({ visible: true }).first();
    await expect(tab(page, first.id)).toBeVisible();
    await expect(tab(page, second.id)).toBeVisible();
    await tab(page, first.id).click();
    await page
      .locator("textarea[data-composer-input]")
      .filter({ visible: true })
      .first()
      .fill("Original conversation draft");
    await tab(page, first.id).click({ button: "right" });
    const moveToWindow = page.getByRole("menuitem", { name: "Move to new window", exact: true });
    await expect(moveToWindow.locator("svg")).toBeVisible();
    await expect(page.locator('[data-menu-surface="true"]')).toHaveCSS("opacity", "1");
    await page.screenshot({
      path: testInfo.outputPath("move-to-window-menu.png"),
      animations: "disabled",
    });
    await moveToWindow.click();
    // A second window downloads the development bundle again, so wait for its page to load
    // before expecting anything on it.
    await expect.poll(() => Boolean(childLoad)).toBe(true);
    await childLoad;
    const detached = child as unknown as Page;
    try {
      await detached.setViewportSize({ width: 1000, height: 760 });
      await expect(tab(detached, first.id)).toBeVisible();
      await expectWindowDragArea(detached, platform);
      if (platform === "win32") {
        await detached.getByTestId("desktop-window-controls").getByRole("button").first().click();
        expect(windowActions).toEqual(["minimize"]);
      }
      await expect(tab(detached, second.id)).toHaveCount(0);
      await expect(tab(page, first.id)).toHaveCount(0);
      await expect(tab(page, second.id)).toBeVisible();
      await expect(
        detached.getByTestId("reattach-panels").filter({ visible: true }).first(),
      ).toBeVisible();
      const conversationComposer = detached
        .locator("textarea[data-composer-input]")
        .filter({ visible: true })
        .first();
      await expect(conversationComposer).toHaveValue("Original conversation draft");
      await conversationComposer.fill("Updated while detached");
      await runWorkspaceAction(detached, "New agent");
      const composer = detached
        .locator("textarea[data-composer-input]")
        .filter({ visible: true })
        .first();
      await expect(composer).toBeVisible();
      await composer.fill("Keep this unsent detached draft");
      await detached.screenshot({
        path: testInfo.outputPath("detached-desktop.png"),
        animations: "disabled",
      });
      await detached.setViewportSize({ width: 390, height: 844 });
      await expectWindowDragArea(detached, platform);
      await expect(
        detached.getByTestId("reattach-panels").filter({ visible: true }).first(),
      ).toBeVisible();
      await detached.screenshot({
        path: testInfo.outputPath("detached-compact.png"),
        animations: "disabled",
      });
      await detached.getByTestId("reattach-panels").filter({ visible: true }).first().click();
      await expect(tab(page, first.id)).toBeVisible();
      await expect(tab(page, second.id)).toBeVisible();
      await expect(
        page.locator("textarea[data-composer-input]").filter({ visible: true }).first(),
      ).toHaveValue("Keep this unsent detached draft");
      await tab(page, first.id).click();
      await expect(
        page.locator("textarea[data-composer-input]").filter({ visible: true }).first(),
      ).toHaveValue("Updated while detached");
      await expect.poll(() => detached.isClosed()).toBe(true);
      expect(daemonStarts).toEqual([]);
      expect(
        (await e2eWorkerClient.fetchAgents({ scope: "active" })).entries.map(
          ({ agent }) => agent.id,
        ),
      ).toEqual(expect.arrayContaining([first.id, second.id]));
      await page.screenshot({
        path: testInfo.outputPath("reattached-desktop.png"),
        animations: "disabled",
      });
    } finally {
      await detached.close().catch(() => undefined);
    }
  });
}
