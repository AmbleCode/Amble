// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, test } from "../support/fixtures";
import type { Page } from "@playwright/test";
import { openAddProjectFlow, addProjectFlow } from "../support/helpers/add-project-flow";
import { installUsageReportsFixture } from "../support/helpers/usage-reports";
import {
  claudeAndCodexReports,
  expectPinnedUsage,
  openCompactSidebar,
  expectCompactSidebarOpen,
} from "../support/helpers/usage-sidebar-item";
import { gotoAppShell } from "../support/helpers/app";
import {
  SHOWCASE_PLUGIN_ID,
  approveSidebarPluginsInUi,
  installSidebarPlugins,
} from "../support/helpers/plugin-sidebar-items";
import {
  FRESH_INSTALL_HIDDEN_ROWS,
  FRESH_INSTALL_ROWS,
  expectFooter,
  expectFooterSeparator,
  hoverAddProject,
  footerScreenshot,
  expectFooterItemHidden,
  expectFooterOrder,
  expectFooterSettingsKeys,
  expectSidebarItemHidden,
  expectSidebarNavSettingsOrder,
  expectPhoneSidebarRows,
  expectStoredSidebarNav,
  leaveSettings,
  moveFooterItemUp,
  moveSidebarNavItemUp,
  openSidebarNavSettings,
  seedSidebarFooterPreferences,
  seedSidebarNavPreferences,
  type SidebarNavKey,
  setFooterItemVisible,
  setSidebarNavItemVisible,
} from "../support/helpers/sidebar-nav-settings";

async function showDeveloperToast(page: Page): Promise<void> {
  await page.evaluate(() => {
    document.getElementById("error-toast")?.remove();
    const toast = document.createElement("div");
    toast.id = "error-toast";
    toast.style.cssText = "position:fixed;inset:0;z-index:2147483647;background:white";
    // Expo renders its unnamed dismiss button in an open shadow root.
    const button = document.createElement("button");
    button.style.cssText = "width:24px;height:24px";
    button.addEventListener("click", () => toast.remove());
    toast.attachShadow({ mode: "open" }).appendChild(button);
    document.body.appendChild(toast);
  });
}

const HIDDEN_ROWS_OFF = FRESH_INSTALL_HIDDEN_ROWS.map((key) => ({ key, visible: false }));

const PHONE = { width: 390, height: 844 };

/** A wide window's Settings leaves New out: the project sidebar always draws it there. */
const WIDE_SETTINGS_ROWS = FRESH_INSTALL_ROWS.filter((key) => key !== "new-workspace");

/**
 * The fixed and More-sheet rows are the phone sidebar's. Settings are changed wide, and the rows are
 * read on a phone.
 */
async function expectPhoneRows(
  page: Page,
  rows: SidebarNavKey[],
  { hidden }: { hidden?: SidebarNavKey } = {},
): Promise<void> {
  const wide = page.viewportSize()!;
  await page.setViewportSize(PHONE);
  await openCompactSidebar(page);
  if (hidden) await expectSidebarItemHidden(page, hidden);
  await expectPhoneSidebarRows(page, rows);
  await page.setViewportSize(wide);
  // The phone drawer stays up until the app re-lays out, so wait for the wide window before the
  // next step looks for a destination.
  await expect(page.locator('[data-testid="sidebar-footer"]:visible')).toHaveCount(1);
}

test("developer toasts leave concurrent sidebar layout checks uninterrupted", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await gotoAppShell(page);
  await openCompactSidebar(page);
  await showDeveloperToast(page);
  await expectPhoneSidebarRows(page, FRESH_INSTALL_ROWS);
  await expect(page.locator("#error-toast")).toBeHidden();
});

test("the footer and the Quick Access Bar keep their fixed controls", async ({ page }) => {
  test.setTimeout(120_000);
  await installUsageReportsFixture(page, { lists: [() => claudeAndCodexReports()] });
  await seedSidebarFooterPreferences(page, [
    { key: "add-project", visible: false },
    { key: "usage", visible: true },
  ]);
  await page.setViewportSize({ width: 1000, height: 900 });
  await gotoAppShell(page);
  await expectPinnedUsage(page, ["31% 5h", "54% wk", "7% 5h", "12% wk"]);
  await expectFooter(page);
  await expectFooterSeparator(page, true);
  await footerScreenshot(page, "footer-desktop-with-rows");
  await hoverAddProject(page);
  await footerScreenshot(page, "header-desktop-add-project-tooltip");
  await openAddProjectFlow(page);
  await page.keyboard.press("Escape");
  await expect(addProjectFlow(page)).toBeHidden();
  await openSidebarNavSettings(page);
  await expectFooterSettingsKeys(page, ["usage"]);
  await setFooterItemVisible(page, "usage", false);
  await leaveSettings(page);
  await expectFooterItemHidden(page, "usage");
  await expectFooterSeparator(page, false);
  await expectFooter(page);
  await footerScreenshot(page, "footer-desktop-without-rows");
  // The phone sidebar has no footer; Add project is in its More sheet.
  await page.setViewportSize({ width: 390, height: 844 });
  await openCompactSidebar(page);
  await expect(page.locator('[data-testid="sidebar-footer"]:visible')).toHaveCount(0);
  await page.locator('[data-testid="sidebar-add-project"]:visible').hover();
  await expect(page.getByTestId("sidebar-add-project-tooltip")).toHaveCount(0);
  await footerScreenshot(page, "header-compact-add-project-hover");
  await openAddProjectFlow(page);
  await page.keyboard.press("Escape");
  await expect(addProjectFlow(page)).toBeHidden();
  await expectCompactSidebarOpen(page);
});

test.describe("Sidebar items in Appearance settings", () => {
  test("owner reorders and hides top-level sidebar items", async ({ page }) => {
    await gotoAppShell(page);

    await test.step("the sidebar starts in the default order", async () => {
      await expectPhoneRows(page, FRESH_INSTALL_ROWS);
    });

    await test.step("the Sidebar section lists the items in the same order, without New", async () => {
      await openSidebarNavSettings(page);
      // The section explains itself through the header's info tooltip, not a paragraph.
      await expect(page.getByTestId("sidebar-nav-section-header-info")).toHaveAccessibleName(
        "About Header",
      );
      await expectSidebarNavSettingsOrder(page, [
        ...WIDE_SETTINGS_ROWS,
        ...FRESH_INSTALL_HIDDEN_ROWS,
      ]);
    });

    await test.step("a phone's Settings lists New too", async () => {
      const wide = page.viewportSize()!;
      await page.setViewportSize(PHONE);
      await expectSidebarNavSettingsOrder(page, [
        ...FRESH_INSTALL_ROWS,
        ...FRESH_INSTALL_HIDDEN_ROWS,
      ]);
      // Items with a keyboard shortcut badge it next to their name. Chords render
      // with Ctrl off macOS, which is what the browser project runs on.
      await expect(
        page.getByTestId("sidebar-nav-item-new-workspace").getByText("Ctrl+N", { exact: true }),
      ).toBeVisible();
      await page.setViewportSize(wide);
    });

    await test.step("moving Schedules up twice lifts it to the top, past the unlisted New", async () => {
      await moveSidebarNavItemUp(page, "schedules");
      await expectSidebarNavSettingsOrder(page, [
        "search",
        "schedules",
        "library",
        "dots",
        ...FRESH_INSTALL_HIDDEN_ROWS,
      ]);
      await moveSidebarNavItemUp(page, "schedules");
      await expectSidebarNavSettingsOrder(page, [
        "schedules",
        "search",
        "library",
        "dots",
        ...FRESH_INSTALL_HIDDEN_ROWS,
      ]);

      await leaveSettings(page);
      await expectPhoneRows(page, ["schedules", "search", "new-workspace", "library", "dots"]);
    });

    await test.step("turning Schedules off removes it from the sidebar", async () => {
      await openSidebarNavSettings(page);
      await setSidebarNavItemVisible(page, "schedules", false);
      await expectStoredSidebarNav(page, [
        { key: "schedules", visible: false },
        // New is stored ahead of Search, though the settings list leaves it out.
        { key: "new-workspace", visible: true },
        { key: "search", visible: true },
        { key: "library", visible: true },
        { key: "dots", visible: true },
        ...HIDDEN_ROWS_OFF,
      ]);

      await leaveSettings(page);
      await expectPhoneRows(page, ["search", "new-workspace", "library", "dots"], {
        hidden: "schedules",
      });
    });

    await test.step("the sidebar keeps that shape across a reload", async () => {
      await page.reload();
      await expectPhoneRows(page, ["search", "new-workspace", "library", "dots"], {
        hidden: "schedules",
      });
    });
  });

  test("renders no top-level items when every one is turned off", async ({ page }) => {
    await seedSidebarNavPreferences(
      page,
      [...FRESH_INSTALL_ROWS, ...FRESH_INSTALL_HIDDEN_ROWS].map((key) => ({
        key,
        visible: false,
      })),
    );
    await page.setViewportSize(PHONE);
    await gotoAppShell(page);
    await openCompactSidebar(page);

    // The sidebar itself still renders; only its top-level nav items are gone.
    await expect(page.locator('[data-testid="sidebar-settings"]:visible')).toBeVisible({
      timeout: 30_000,
    });
    await expectPhoneSidebarRows(page, []);

    // Wide: New chat heads the project sidebar whatever the rows say, under the one strip that
    // drags the window. No empty divider is left behind.
    await page.setViewportSize({ width: 1280, height: 720 });
    await expect(page.getByTestId("sidebar-settings")).toBeVisible();
    const strip = page.locator('[data-testid="sidebar-nav-drag-strip"]:visible');
    await expect(strip).toHaveCount(1);
    const stripBox = (await strip.boundingBox())!;
    const newChatBox = (await page.getByTestId("sidebar-global-new-workspace").boundingBox())!;
    expect(stripBox.y + stripBox.height).toBeLessThanOrEqual(newChatBox.y + 0.5);
    await expect(page.locator('[data-testid="sidebar-nav-separator"]:visible')).toHaveCount(0);
  });
});

test.describe("Sidebar footer rows in Appearance settings", () => {
  const syncKey = `plugin:${SHOWCASE_PLUGIN_ID}:sync`;
  const brokenKey = `plugin:${SHOWCASE_PLUGIN_ID}:broken`;
  let cleanup: () => Promise<void>;

  test.beforeEach(async () => {
    ({ cleanup } = await installSidebarPlugins());
  });

  test.afterEach(async () => {
    await cleanup();
  });

  test("owner reorders and hides footer rows; the icon row stays fixed", async ({ page }) => {
    test.setTimeout(120_000);
    // The Usage item shows only with summary data.
    await installUsageReportsFixture(page, { lists: [() => claudeAndCodexReports()] });
    // The icon row is the Quick Access Bar's, which gives way to the sidebar's own row from 1100pt.
    await page.setViewportSize({ width: 1000, height: 900 });
    // Keys for the fixed footer icon buttons are ignored.
    await seedSidebarFooterPreferences(page, [
      { key: "usage", visible: true },
      { key: "help", visible: false },
      { key: "hosts", visible: false },
      { key: "import", visible: false },
    ]);
    await gotoAppShell(page);
    await approveSidebarPluginsInUi(page);

    await test.step("the Footer card lists only the footer rows", async () => {
      await openSidebarNavSettings(page);
      await expect(page.getByTestId("sidebar-nav-section-footer-info")).toHaveAccessibleName(
        "About Footer",
      );
      await expectFooterSettingsKeys(page, ["usage", syncKey, brokenKey]);
      await leaveSettings(page);
      await expectFooterOrder(page, ["usage", syncKey]);
      await expectFooter(page);
      await expectFooterSeparator(page, true);
    });

    await test.step("moving Sync up and hiding the Usage item changes the rows", async () => {
      await openSidebarNavSettings(page);
      await moveFooterItemUp(page, syncKey);
      await setFooterItemVisible(page, "usage", false);
      await expectFooterSettingsKeys(page, [syncKey, "usage", brokenKey]);
      await leaveSettings(page);
      await expectFooterItemHidden(page, "usage");
      await expect(
        page.locator(`[data-testid="plugin-sidebar-footer-${SHOWCASE_PLUGIN_ID}-sync"]:visible`),
      ).toBeVisible();
      await expectFooter(page);
      await expectFooterSeparator(page, true);
    });

    await test.step("the rows keep that shape across a reload", async () => {
      await page.reload();
      await expect(
        page.locator(`[data-testid="plugin-sidebar-footer-${SHOWCASE_PLUGIN_ID}-sync"]:visible`),
      ).toBeVisible({ timeout: 30_000 });
      await expectFooterItemHidden(page, "usage");
      await expectFooter(page);
      await expectFooterSeparator(page, true);
      await openSidebarNavSettings(page);
      await expectFooterSettingsKeys(page, [syncKey, "usage", brokenKey]);
    });
  });
});

test("a fresh install shows the short sidebar", async ({ page }) => {
  await page.setViewportSize(PHONE);
  await gotoAppShell(page);
  await openCompactSidebar(page);
  await expectPhoneSidebarRows(page, FRESH_INSTALL_ROWS);
});

test("Footer settings hold what the footer draws, and Git history sits under Tabs", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoAppShell(page);
  await openSidebarNavSettings(page);
  const footer = page.getByTestId("sidebar-nav-section-footer");
  await expect(footer.getByTestId("settings-sidebar-computer-stats")).toBeVisible();
  await expect(footer.getByTestId("settings-sidebar-reply-costs")).toBeVisible();
  await expect(footer.getByTestId("settings-git-history")).toHaveCount(0);
  const tabs = page.getByTestId("settings-sidebar-built-in-tools");
  await expect(tabs.getByTestId("settings-git-history")).toBeVisible();

  // A phone has no footer, so it offers neither of the rows only the footer draws.
  await page.setViewportSize(PHONE);
  await expect(page.getByTestId("settings-git-history")).toBeVisible();
  await expect(page.getByTestId("settings-sidebar-computer-stats")).toHaveCount(0);
  await expect(page.getByTestId("settings-sidebar-reply-costs")).toHaveCount(0);
});
