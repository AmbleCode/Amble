import path from "node:path";
import { expect, test, type Page } from "../support/fixtures";
import { gotoAppShell, openSettings } from "../support/helpers/app";
import {
  goBackInSettings,
  openCompactSettings,
  openSettingsSection,
} from "../support/helpers/settings";
import { buildNewWorkspaceRoute, buildSettingsSectionRoute } from "@/utils/host-routes";
import { getServerId } from "../support/helpers/server-id";

// Substitute Electron IPC only; navigation, settings owners and persistence use
// the real themed app. The same spec can run against the retained dev preview.
async function desktopSettings(page: Page, largeText: boolean) {
  await page.addInitScript((enlarged) => {
    window.ambleDesktop = {
      platform: "darwin",
      events: { on: () => () => undefined },
      invoke: async (command) => {
        if (command === "get_desktop_settings")
          return {
            releaseChannel: "stable",
            daemon: { manageBuiltInDaemon: false, keepRunningAfterQuit: true },
          };
        if (command === "desktop_daemon_status")
          return { status: "stopped", desktopManaged: false, ownedByDesktop: false };
        if (command === "desktop_daemon_logs") return { logPath: "", contents: "" };
        return null;
      },
    };
    if (!sessionStorage.getItem("general-layout-seeded")) {
      localStorage.setItem(
        "@amble:app-settings",
        JSON.stringify({
          theme: enlarged ? "light" : "dark",
          uiBaseFontSize: enlarged ? 21 : 14,
          sendBehavior: "queue",
          openInSidePane: {
            explorerFiles: true,
            diffs: false,
            chatFiles: true,
            diffFiles: false,
            subagents: true,
          },
          pullRequestOpenLocation: "explorer",
        }),
      );
      sessionStorage.setItem("general-layout-seeded", "1");
    }
  }, largeText);
}

const visibleId = (page: Page, id: string) => page.locator(`[data-testid="${id}"]:visible`);

async function openGeneral(page: Page, width: number) {
  if (width > 800) {
    await openSettings(page);
  } else {
    await openCompactSettings(page, buildNewWorkspaceRoute({ serverId: getServerId() }));
    const general = visibleId(page, "settings-sidebar").getByRole("button", {
      name: "General",
      exact: true,
    });
    if (!(await general.isVisible())) await visibleId(page, "settings-scope-this-device").click();
    await openSettingsSection(page, "general");
  }
}

async function expectPreferences(page: Page) {
  for (const [source, destination] of [
    ["explorerFiles", "On the side"],
    ["diffs", "Main panel"],
    ["chatFiles", "On the side"],
    ["diffFiles", "Main panel"],
    ["subagents", "On the side"],
    ["pullRequests", "Explorer sidebar"],
  ]) {
    await expect(visibleId(page, `settings-layout-${source}`).getByRole("button")).toHaveText(
      destination,
    );
  }
}

for (const { width, largeText, name } of [
  { width: 1440, largeText: false, name: "desktop" },
  { width: 390, largeText: false, name: "compact" },
  { width: 320, largeText: true, name: "narrow-light-large-text" },
]) {
  test(`Chat & panes includes Layout and retains preferences (${name})`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width, height: 1000 });
    await desktopSettings(page, largeText);
    await gotoAppShell(page);
    await openGeneral(page, width);
    await expect(visibleId(page, "settings-detail-scope-subtitle")).toHaveCount(0);
    const sync = visibleId(page, "settings-account-list-sync");
    await expect(sync).toContainText("Syncs your chats, pins and sidebar layout across devices.");
    await sync.scrollIntoViewIfNeeded();
    if (process.env.PASEO_QA_SCREENSHOT_DIR)
      await page.screenshot({
        path: path.join(process.env.PASEO_QA_SCREENSHOT_DIR, `sidebar-sync-general-${name}.png`),
      });
    // The open-location rows and the send behaviour are on Chat & panes.
    await page.goto(buildSettingsSectionRoute("chat"));
    await expect(visibleId(page, "settings-general-layout")).toBeVisible();
    await expect(page.getByRole("button", { name: /.*Queue.*/ }).first()).toBeVisible();
    await expectPreferences(page);
    await visibleId(page, "settings-layout-diffs").getByRole("button").click();
    await page.getByRole("menuitem", { name: "On the side", exact: true }).click();
    await expect(visibleId(page, "settings-layout-diffs").getByRole("button")).toHaveText(
      "On the side",
    );
    const layout = visibleId(page, "settings-general-layout");
    await layout.scrollIntoViewIfNeeded();
    for (const button of await layout.getByRole("button").all()) {
      const bounds = await button.boundingBox();
      expect(bounds).not.toBeNull();
      expect(bounds!.x).toBeGreaterThanOrEqual(0);
      expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(width);
    }
    const captureDirectory = process.env.PASEO_QA_SCREENSHOT_DIR;
    if (captureDirectory) {
      await page.screenshot({ path: path.join(captureDirectory, `general-layout-${name}.png`) });
    }
    await visibleId(page, "settings-layout-pullRequests").getByRole("button").click();
    await page.getByRole("menuitem", { name: "On the side", exact: true }).click();
    await expect(visibleId(page, "settings-layout-pullRequests").getByRole("button")).toHaveText(
      "On the side",
    );
    await page.reload({ waitUntil: "domcontentloaded" });
    await expect(visibleId(page, "settings-layout-diffs").getByRole("button")).toHaveText(
      "On the side",
    );
    await expect(visibleId(page, "settings-layout-diffFiles").getByRole("button")).toHaveText(
      "Main panel",
    );
    await expect(visibleId(page, "settings-layout-chatFiles").getByRole("button")).toHaveText(
      "On the side",
    );
    await expect(visibleId(page, "settings-layout-pullRequests").getByRole("button")).toHaveText(
      "On the side",
    );
    if (width > 800) {
      await expect(visibleId(page, "settings-detail-header-title")).toHaveText("Chat & panes");
      await expect(
        visibleId(page, "settings-sidebar").getByRole("button", {
          name: "Chat & panes",
          exact: true,
        }),
      ).toHaveAttribute("aria-current", "location");
    } else {
      await goBackInSettings(page);
    }
    const search = visibleId(page, "settings-search-input");
    await search.fill("Layout");
    const result = visibleId(page, "settings-search-result-app-chat");
    await expect(result).toContainText("Chat & panes");
    await result.click();
    await expect(
      visibleId(page, "settings-layout-explorerFiles").getByRole("button"),
    ).toBeFocused();
    if (width <= 800) await goBackInSettings(page);
    const sidebar = visibleId(page, "settings-sidebar");
    await expect(sidebar.getByRole("button", { name: "Layout", exact: true })).toHaveCount(0);
    const chat = sidebar.getByRole("button", { name: "Chat & panes", exact: true });
    if (!(await chat.isVisible())) {
      await visibleId(page, "settings-scope-this-device").click();
    }
    await chat.click();
    await expect(visibleId(page, "settings-general-layout")).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test("ordinary browser settings leave out the desktop-only layout rows", async ({ page }) => {
  await gotoAppShell(page);
  await openSettings(page);
  await expect(visibleId(page, "settings-detail-header-title")).toHaveText("General");
  await expect(visibleId(page, "settings-detail-scope-subtitle")).toHaveCount(0);
  await page.goto(buildSettingsSectionRoute("chat"));
  await expect(visibleId(page, "settings-detail-header-title")).toHaveText("Chat & panes");
  await expect(visibleId(page, "settings-general-layout")).toHaveCount(0);
  await visibleId(page, "settings-search-input").fill("Open location");
  await expect(visibleId(page, "settings-search-result-app-chat")).toHaveCount(0);
});
