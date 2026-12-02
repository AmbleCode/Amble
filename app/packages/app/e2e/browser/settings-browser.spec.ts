import path from "node:path";
import { expect, test, type Page } from "../support/fixtures";
import { gotoAppShell, openSettings } from "../support/helpers/app";
import {
  goBackInSettings,
  openCompactSettings,
  openSettingsSection,
} from "../support/helpers/settings";
import { buildOpenProjectRoute } from "@/utils/host-routes";

const visibleId = (page: Page, id: string) => page.locator(`[data-testid="${id}"]:visible`);

async function desktopBrowserSettings(
  page: Page,
  largeText: boolean,
  experienceMode: "guided" | "developer",
) {
  await page.addInitScript(
    ({ enlarged, mode }) => {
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
        browser: {
          profiles: {
            request: async () => ({
              ok: true,
              data: {
                kind: "profiles",
                profiles: [
                  { id: "default", name: "Default", partition: "persist:browser", activeTabs: 0 },
                  {
                    id: "customer",
                    name: "Customer test account with a long profile name",
                    partition: "persist:customer",
                    activeTabs: 0,
                  },
                ],
              },
            }),
          },
          clearProfile: async () => {
            sessionStorage.setItem("browser-settings-cleared", "1");
          },
        },
      };
      if (!sessionStorage.getItem("browser-settings-seeded")) {
        localStorage.setItem(
          "@paseo:app-settings",
          JSON.stringify({
            theme: enlarged ? "light" : "dark",
            uiBaseFontSize: enlarged ? 21 : 14,
            experienceMode: mode,
            serviceUrlBehavior: "external",
            sendBehavior: "queue",
          }),
        );
        sessionStorage.setItem("browser-settings-seeded", "1");
      }
    },
    { enlarged: largeText, mode: experienceMode },
  );
}

async function openDeviceSettings(page: Page, width: number) {
  if (width > 800) await openSettings(page);
  else {
    await openCompactSettings(page, buildOpenProjectRoute());
    const general = visibleId(page, "settings-sidebar").getByRole("button", {
      name: "General",
      exact: true,
    });
    if (!(await general.isVisible())) await visibleId(page, "settings-scope-this-device").click();
    await openSettingsSection(page, "general");
  }
}

for (const { width, largeText, name, mode } of [
  { width: 1440, largeText: false, name: "desktop", mode: "developer" },
  { width: 390, largeText: false, name: "compact", mode: "developer" },
  { width: 320, largeText: true, name: "narrow-light-large-text", mode: "developer" },
  { width: 1440, largeText: false, name: "simplified-desktop", mode: "guided" },
  { width: 390, largeText: false, name: "simplified-compact", mode: "guided" },
] as const) {
  test(`Browser groups settings and preserves preferences (${name})`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.setViewportSize({ width, height: 1000 });
    await desktopBrowserSettings(page, largeText, mode);
    await gotoAppShell(page);
    await openDeviceSettings(page, width);
    await expect(visibleId(page, "settings-browser-service-urls")).toHaveCount(0);
    await expect(visibleId(page, "settings-browser-data")).toHaveCount(0);
    await expect(visibleId(page, "settings-browser-profiles")).toHaveCount(0);
    if (width <= 800) await goBackInSettings(page);
    await openSettingsSection(page, "browser");
    const urls = visibleId(page, "settings-browser-service-urls");
    await expect(urls.getByRole("button")).toHaveText("External browser");
    await expect(visibleId(page, "settings-browser-data")).toContainText("Cookies and site data");
    await expect(visibleId(page, "settings-browser-profiles")).toContainText("Browser profiles");
    await expect(page.getByRole("button", { name: "Refresh", exact: true })).toBeVisible();
    if (process.env.PASEO_QA_SCREENSHOT_DIR)
      await page.screenshot({
        path: path.join(process.env.PASEO_QA_SCREENSHOT_DIR, `browser-settings-${name}.png`),
      });
    if (width === 1440) {
      const clear = visibleId(page, "settings-browser-data").getByRole("button", {
        name: "Clear browser data",
        exact: true,
      });
      page.once("dialog", (dialog) => dialog.dismiss());
      await clear.click();
      await expect(clear).toBeEnabled();
      expect(
        await page.evaluate(() => sessionStorage.getItem("browser-settings-cleared")),
      ).toBeNull();
      page.once("dialog", (dialog) => dialog.accept());
      await clear.click();
      await expect
        .poll(() => page.evaluate(() => sessionStorage.getItem("browser-settings-cleared")))
        .toBe("1");
    }
    await urls.getByRole("button").click();
    await page.getByRole("menuitem", { name: "In Amble", exact: true }).click();
    await expect(urls.getByRole("button")).toHaveText("In Amble");
    await page.reload({ waitUntil: "domcontentloaded" });
    await openDeviceSettings(page, width);
    if (width <= 800) await goBackInSettings(page);
    await openSettingsSection(page, "browser");
    await expect(visibleId(page, "settings-browser-service-urls").getByRole("button")).toHaveText(
      "In Amble",
    );
    for (const [query, anchor] of [
      ["Cookies and site data", "settings-browser-data"],
      ["Browser profiles", "settings-browser-profiles"],
      ["Clicking a script's service URL", "settings-browser-service-urls"],
    ]) {
      if (width <= 800) await goBackInSettings(page);
      await visibleId(page, "settings-search-input").fill(query);
      await visibleId(page, "settings-search-result-app-browser").click();
      await expect(visibleId(page, anchor)).toBeVisible();
      await expect
        .poll(() =>
          visibleId(page, anchor).evaluate((element) => element.contains(document.activeElement)),
        )
        .toBe(true);
    }
    expect(errors).toEqual([]);
  });
}

test("ordinary web browser omits desktop Browser settings and search", async ({ page }) => {
  await gotoAppShell(page);
  await openSettings(page);
  await expect(
    visibleId(page, "settings-sidebar").getByRole("button", { name: "Browser", exact: true }),
  ).toHaveCount(0);
  await visibleId(page, "settings-search-input").fill("Cookies and site data");
  await expect(visibleId(page, "settings-search-result-app-browser")).toHaveCount(0);
});
