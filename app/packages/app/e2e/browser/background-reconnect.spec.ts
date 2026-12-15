// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, test as base } from "../support/fixtures";
import type { Locator, Page, TestInfo, WebSocketRoute } from "@playwright/test";
import {
  startIsolatedHostDaemon,
  type IsolatedHostDaemon,
} from "../support/helpers/isolated-host-daemon";
import { seedSavedSettingsHosts } from "../support/helpers/settings";
import { setTabVisibility } from "../support/helpers/workspace-ui";

const test = base.extend<{ reconnectHost: IsolatedHostDaemon }>({
  reconnectHost: async ({ e2eWorker }, provide) => {
    void e2eWorker;
    const daemon = await startIsolatedHostDaemon("background-reconnect");
    try {
      await provide(daemon);
    } finally {
      await daemon.close();
    }
  },
});

test.describe.configure({ timeout: 120_000 });

async function captureHost({
  page,
  testInfo,
  name,
}: {
  page: Page;
  testInfo: TestInfo;
  name: string;
}): Promise<void> {
  await page.screenshot({ path: testInfo.outputPath(`${name}.png`) });
}

async function refocusConnectedTab(page: Page): Promise<void> {
  await setTabVisibility(page, "visible");
  await expect(page.getByText("Online", { exact: true })).toBeVisible();
}

// The default host is only held back for the one page load after seeding, so each opener below
// seeds and then loads its page once.
async function seedReconnectHost(page: Page, daemon: IsolatedHostDaemon): Promise<void> {
  await page.goto("/");
  await seedSavedSettingsHosts(page, [
    {
      serverId: daemon.serverId,
      label: "Reconnect QA",
      endpoint: `127.0.0.1:${daemon.port}`,
    },
  ]);
}

async function openHostOverview(page: Page, daemon: IsolatedHostDaemon): Promise<void> {
  await seedReconnectHost(page, daemon);
  await page.goto(`/settings/hosts/${daemon.serverId}/daemon`);
  await expect(page.getByText("Online", { exact: true })).toBeVisible();
}

// A computer's name is edited on its page under Computers. The route marked active there is the
// same "online" connection state the daemon page shows as "Online".
async function openClientHost(page: Page, daemon: IsolatedHostDaemon): Promise<Locator> {
  await seedReconnectHost(page, daemon);
  await page.goto(`/settings/device-hosts/${daemon.serverId}`);
  const activeRoute = page
    .getByTestId("host-page-connections-card")
    .getByText("Active", { exact: true });
  await expect(activeRoute).toBeVisible();
  return activeRoute;
}

async function restartHostWhileHidden(page: Page, daemon: IsolatedHostDaemon): Promise<void> {
  const reconnectedSocket = page.waitForEvent("websocket", {
    timeout: 30_000,
    predicate: (socket) => new URL(socket.url()).port === String(daemon.port),
  });
  await daemon.restart();
  await reconnectedSocket;
  await expect(page.getByText("Online", { exact: true })).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => document.visibilityState)).toBe("hidden");
}

test("a hidden tab reconnects after daemon restart and stays connected on refocus", async ({
  page,
  reconnectHost,
}, testInfo) => {
  await openHostOverview(page, reconnectHost);
  await captureHost({ page, testInfo, name: "before-hide" });
  await setTabVisibility(page, "hidden");
  await restartHostWhileHidden(page, reconnectHost);
  await captureHost({ page, testInfo, name: "reconnected-while-hidden" });
  await refocusConnectedTab(page);
  await captureHost({ page, testInfo, name: "reconnected-after-refocus" });
});

test("compact wake-up recovers a silent connection without a bottom strip or losing a draft", async ({
  page,
  reconnectHost,
}, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const sockets = new Set<WebSocketRoute>();
  const suspended = new Set<WebSocketRoute>();
  let suspendedMessageCount = 0;
  await page.routeWebSocket(new RegExp(`:${reconnectHost.port}/ws`), (browser) => {
    sockets.add(browser);
    const server = browser.connectToServer();
    browser.onMessage((message) => {
      if (!suspended.has(browser)) server.send(message);
      else suspendedMessageCount += 1;
    });
    server.onMessage((message) => {
      if (!suspended.has(browser)) browser.send(message);
    });
  });
  const activeRoute = await openClientHost(page, reconnectHost);
  await expect(page.getByTestId("mobile-connection-notice")).toBeHidden();
  const originalSocketCount = sockets.size;
  await setTabVisibility(page, "hidden");
  for (const socket of sockets) suspended.add(socket);
  await setTabVisibility(page, "visible");
  await expect.poll(() => suspendedMessageCount).toBeGreaterThan(0);
  expect(await page.getByTestId("mobile-connection-notice").count()).toBe(0);
  await captureHost({ page, testInfo, name: "compact-wake-without-bottom-strip" });

  // A local action must respond while the old socket is silent. The draft stays
  // in its existing owner through recovery; reconnect must not reload the app.
  await page.getByTestId("host-page-label-edit-button").click();
  const editor = page.getByTestId("host-page-rename-modal");
  // Compact sheet content is portaled outside the sheet's anchor element.
  const draft = page.getByTestId("host-page-rename-modal-input");
  await expect(editor).toBeVisible();
  await draft.fill("Unsaved phone draft");
  // Foreground verification allows two 5s silent windows before it drops the socket and
  // reconnects, so the replacement socket needs more than the default 10s.
  await expect.poll(() => sockets.size, { timeout: 40_000 }).toBeGreaterThan(originalSocketCount);
  await expect(activeRoute).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId("mobile-connection-notice")).toBeHidden({ timeout: 15_000 });
  await expect(draft).toHaveValue("Unsaved phone draft");
  await captureHost({ page, testInfo, name: "compact-reconnected-draft-retained" });
});
