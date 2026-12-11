import path from "node:path";
import type { WebSocketRoute } from "@playwright/test";
import { expect, test, type Page } from "../support/fixtures";
import { gotoAppShell, openSettings } from "../support/helpers/app";
import { seedWorkspace } from "../support/helpers/seed-client";
import { getServerId } from "../support/helpers/server-id";
import {
  closeSidebarDisplayPreferences,
  openSidebarDisplayPage,
  openSidebarProjectFilter,
  selectAllProjectsFilter,
  selectSidebarStatusGrouping,
  toggleProjectFilter,
} from "../support/helpers/sidebar";

const description =
  "Project and workspace order, expanded sections, grouping and filters follow you between connected devices. Offline edits sync after reconnection. Requires the updated Host daemon.";
const projectList = (page: Page) => page.getByTestId("sidebar-project-workspace-list-scroll");
const statusList = (page: Page) => page.getByTestId("sidebar-status-list-scroll");

test("two independent devices sync sidebar choices, replay offline edits and honor the switch", async ({
  page,
  browser,
}) => {
  test.setTimeout(180_000);
  const alpha = await seedWorkspace({ repoPrefix: "sidebar-sync-alpha-", title: "Alpha sync" });
  const beta = await seedWorkspace({ repoPrefix: "sidebar-sync-beta-", title: "Beta sync" });
  const second = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const errors: string[] = [];
  const sockets: WebSocketRoute[] = [];
  let offline = false;
  page.on("pageerror", (error) => errors.push(error.message));
  try {
    await page.setViewportSize({ width: 1440, height: 1000 });
    await gotoAppShell(page);
    await expect(projectList(page)).toBeVisible({ timeout: 30_000 });
    const seed = (await page.context().storageState()).origins.map((origin) => ({
      origin: origin.origin,
      localStorage: origin.localStorage.filter((item) =>
        [
          "@paseo:e2e",
          "@paseo:e2e-seed-nonce",
          "@paseo:daemon-registry",
          "@paseo:create-agent-preferences",
          "lyre.onboarding.v1",
          // Match the fixture setup without copying any sidebar sync state.
          "@paseo:plugin-execution-approvals",
        ].includes(item.name),
      ),
    }));
    await second.addInitScript((origins) => {
      const origin = origins.find((item) => item.origin === location.origin);
      for (const item of origin?.localStorage ?? []) localStorage.setItem(item.name, item.value);
    }, seed);
    await second.route(/:(6767)\b/, (route) => route.abort());
    await second.routeWebSocket(/.*/, (socket) => {
      if (offline || /:(6767)\b/.test(socket.url())) {
        void socket.close({ code: 1008 });
        return;
      }
      sockets.push(socket);
      socket.connectToServer();
    });
    const phone = await second.newPage();
    phone.on("pageerror", (error) => errors.push(error.message));
    await phone.goto(page.url());
    await expect(projectList(phone)).toBeVisible({ timeout: 30_000 });
    const betaRow = (target: Page) =>
      target.getByTestId(`sidebar-workspace-row-${getServerId()}:${beta.workspaceId}`);
    await expect(betaRow(page)).toBeVisible();
    await expect(betaRow(phone)).toBeVisible();
    await page.getByTestId(`sidebar-project-row-${beta.projectKey}`).click();
    await expect(betaRow(phone)).toHaveCount(0, { timeout: 15_000 });
    await page.getByTestId(`sidebar-project-row-${beta.projectKey}`).click();
    await expect(betaRow(phone)).toBeVisible({ timeout: 15_000 });
    await openSidebarProjectFilter(page);
    await toggleProjectFilter(page, alpha.projectKey);
    await closeSidebarDisplayPreferences(page);
    await expect(betaRow(phone)).toHaveCount(0, { timeout: 15_000 });
    await openSidebarProjectFilter(page);
    await selectAllProjectsFilter(page);
    await closeSidebarDisplayPreferences(page);
    await expect(betaRow(phone)).toBeVisible({ timeout: 15_000 });
    await selectSidebarStatusGrouping(page);
    await closeSidebarDisplayPreferences(page);
    await expect(statusList(phone)).toBeVisible({ timeout: 15_000 });
    offline = true;
    await second.setOffline(true);
    await Promise.all(sockets.map((socket) => socket.close({ code: 1001 })));
    await openSidebarDisplayPage(phone, "sidebar-display-grouping");
    await phone.getByTestId("sidebar-grouping-project").click();
    await closeSidebarDisplayPreferences(phone);
    await expect(projectList(phone)).toBeVisible();
    // Exercise the offline debounce/retry with the existing socket explicitly closed.
    await phone.waitForTimeout(2500);
    await expect(statusList(page)).toBeVisible();
    offline = false;
    await second.setOffline(false);
    await expect(projectList(page)).toBeVisible({ timeout: 20_000 });
    await openSettings(phone);
    const control = phone.getByRole("switch", { name: "Sync chat and workspace lists" });
    await expect(control).toBeChecked();
    await control.click();
    await expect(control).not.toBeChecked();
    await phone.getByTestId("settings-back-to-workspace").click();
    await selectSidebarStatusGrouping(phone);
    await closeSidebarDisplayPreferences(phone);
    await expect(statusList(phone)).toBeVisible();
    await expect(projectList(page)).toBeVisible();
    await openSettings(phone);
    await control.click();
    await phone.getByTestId("settings-back-to-workspace").click();
    await expect(projectList(phone)).toBeVisible({ timeout: 15_000 });
    await expect(projectList(page)).toBeVisible();
    await openSettings(page);
    await expect(page.getByTestId("settings-account-list-sync")).toContainText(description);
    await page.getByTestId("settings-account-list-sync").scrollIntoViewIfNeeded();
    if (process.env.PASEO_QA_SCREENSHOT_DIR)
      await page.screenshot({
        path: path.join(process.env.PASEO_QA_SCREENSHOT_DIR, "sidebar-sync-general-desktop.png"),
      });
    expect(errors).toEqual([]);
  } finally {
    await second.close();
    await beta.cleanup();
    await alpha.cleanup();
  }
});
