import { expect, test, type Page } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { getServerId } from "../support/helpers/server-id";
import { buildSettingsHostSectionRoute } from "@/utils/host-routes";

/**
 * Publish shell, keyboard and resize smoke on the isolated fixture. The active cases open the
 * real Explorer tab and exercise keyboard/resize lifecycle; they do not assert settled setup/review
 * states. Self/Dokploy is absent from the current UI.
 * No live service, install, credential or release.
 */

const SHOTS = "../../../output/ui-main-20260921/publish-deploy-round-3/current";

async function openPublishTab(page: Page) {
  await page.getByTestId("workspace-explorer-toggle").first().click();
  await page.getByTestId("workspace-tab-publish").filter({ visible: true }).click();
  await expect(page.getByTestId("store-publish-panel")).toBeVisible({ timeout: 30_000 });
}

async function openPublish(page: Page) {
  await gotoAppShell(page);
  await openPublishTab(page);
}

test.describe("Publish acceptance", () => {
  test("Publish has no Self destination or Dokploy panel", async ({ page, withWorkspace }) => {
    await page.addInitScript(() => {
      const key = "@amble:app-settings";
      const saved = JSON.parse(localStorage.getItem(key) ?? "{}");
      localStorage.setItem(key, JSON.stringify({ ...saved, experienceMode: "developer" }));
    });
    const workspace = await withWorkspace({ prefix: "publish-no-self-" });
    await workspace.navigateTo();
    await openPublish(page);
    await expect(page.getByTestId("store-publish-target-self")).toHaveCount(0);
    await expect(page.getByTestId("deployment-target-panel")).toHaveCount(0);
    await page.goto(buildSettingsHostSectionRoute(getServerId(), "containers"));
    // A current computer gets Containers from its plugin, so the section offers the install.
    await expect(page.getByTestId("containers-install-plugin")).toBeVisible();
    await expect(page.getByTestId("dokploy-runtime-panel")).toHaveCount(0);
  });
  test("real store radios: single tab stop, arrows/Home/End move selection + focus, Space keeps", async ({
    page,
    withWorkspace,
  }) => {
    test.setTimeout(180_000);
    const workspace = await withWorkspace({ prefix: "publish-radio-" });
    await workspace.navigateTo();
    await openPublish(page);

    const android = page.getByTestId("store-publish-platform-android");
    const ios = page.getByTestId("store-publish-platform-ios");
    await expect(android).toBeVisible();
    await expect(android).toHaveAttribute("role", "radio");
    const checked = page.locator('[data-testid^="store-publish-platform-"][aria-checked="true"]');
    await expect(checked).toHaveCount(1);
    const checkedId = await checked.first().getAttribute("data-testid");
    const first = checkedId === "store-publish-platform-android" ? android : ios;
    const other = checkedId === "store-publish-platform-android" ? ios : android;
    expect(await first.getAttribute("tabindex")).toBe("0");
    expect(await other.getAttribute("tabindex")).toBe("-1");

    await first.focus();
    await page.keyboard.press("ArrowDown");
    await expect(other).toHaveAttribute("aria-checked", "true");
    await expect(other).toBeFocused();
    expect(await other.getAttribute("tabindex")).toBe("0");

    await page.keyboard.press("Space");
    await expect(other).toHaveAttribute("aria-checked", "true");

    await page.keyboard.press("Home");
    await expect(first).toBeFocused();
    await page.keyboard.press("End");
    await expect(other).toBeFocused();
    // The real sheet is still Checking here (no host service); label honestly.
    await page.screenshot({ path: `${SHOTS}/publish-checking-1280.png` });
  });

  test("compact Publish opens the same tab inside the viewport", async ({
    page,
    withWorkspace,
  }) => {
    test.setTimeout(180_000);
    const workspace = await withWorkspace({ prefix: "publish-compact-" });
    await workspace.navigateTo();
    await openPublish(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await openPublishTab(page);
    await expect(page.getByTestId("store-publish-panel")).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1),
      )
      .toBe(true);
    await page.screenshot({ path: `${SHOTS}/publish-compact-390-checking.png` });
  });
});
