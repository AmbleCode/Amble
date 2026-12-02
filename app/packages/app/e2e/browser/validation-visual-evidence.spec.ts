import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { buildSettingsSectionRoute } from "@/utils/host-routes";

/**
 * Real-app themed visual evidence for root review. It only navigates and captures settled
 * layouts (no behavioral assertions beyond the surface being visible), so it can run alongside
 * the focused suites without repeating them. Screenshots land in a stable output directory, not
 * the replaceable test-results folder.
 *
 * Limits: the browser fixture has no local-owner bridge, so the app-only Share sheet cannot be
 * captured here (covered by the component fixture and source review). Library data comes from
 * the fixture daemon; representative-data captures come from the component browser fixture.
 */

const SHOTS = "../../../output/ui-main-20260921/evidence/validation-screenshots";

test("captures the real-theme Library and Connect intents at desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await gotoAppShell(page);
  await page.goto("/open-project");
  await expect(page.getByTestId("library-screen")).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: `${SHOTS}/library-real-desktop-1280.png`, fullPage: false });

  await page.goto(buildSettingsSectionRoute("general"));
  await page.getByTestId("settings-add-host").click();
  await expect(page.getByTestId("add-host-method-modal")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("add-host-intent-my-computer")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/connect-real-desktop-1280.png`, fullPage: false });
});

test("captures the real-theme Library and Connect intents at 390px", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await gotoAppShell(page);
  await page.goto("/open-project");
  await expect(page.getByTestId("library-screen")).toBeVisible({ timeout: 30_000 });
  await page.screenshot({ path: `${SHOTS}/library-real-390.png`, fullPage: false });

  await page.goto(buildSettingsSectionRoute("general"));
  await page.getByTestId("settings-add-host").click();
  await expect(page.getByTestId("add-host-method-modal")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId("add-host-intent-my-computer")).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/connect-real-390.png`, fullPage: false });
});
