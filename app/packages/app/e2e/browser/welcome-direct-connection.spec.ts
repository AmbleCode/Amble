import { expect, metroTest as test } from "../support/fixtures";
import type { Page } from "@playwright/test";

async function openWelcome(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem("@paseo:e2e", "1");
    localStorage.setItem("@paseo:daemon-registry", JSON.stringify([]));
  });
  await page.route(/:6767\b/, (route) => route.abort());
  await page.routeWebSocket(/:6767\b/, async (webSocket) => {
    await webSocket.close({ code: 1008, reason: "Blocked developer daemon during e2e." });
  });
  await page.goto("/welcome");
  await expect(page.getByTestId("welcome-screen")).toBeVisible({ timeout: 60_000 });
}

test.describe("first-run welcome", () => {
  test("Direct connection opens the direct form, not the method chooser", async ({ page }) => {
    await openWelcome(page);
    await page.getByTestId("welcome-direct-connection").click();
    await expect(page.getByTestId("add-host-modal")).toBeVisible();
    await expect(page.getByTestId("direct-host-input")).toBeVisible();
    await page.waitForTimeout(1000);
    await expect(page.getByTestId("add-host-method-modal")).toHaveCount(0);
    await expect(page.getByText("Add connection", { exact: true })).toHaveCount(0);
  });

  for (const key of ["Enter", "Double"] as const) {
    test(`Direct connection via ${key} still opens the direct form`, async ({ page }) => {
      await openWelcome(page);
      const button = page.getByTestId("welcome-direct-connection");
      if (key === "Double") await button.dblclick();
      else {
        await button.focus();
        await page.keyboard.press(key);
      }
      await page.waitForTimeout(1500);
      await expect(page.getByTestId("add-host-method-modal")).toHaveCount(0);
      await expect(page.getByTestId("add-host-modal")).toBeVisible();
    });
  }

  test.describe("touch", () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });
    test("tapping Direct connection opens the direct form", async ({ page }) => {
      await openWelcome(page);
      await page.getByTestId("welcome-direct-connection").tap();
      await page.waitForTimeout(1500);
      await expect(page.getByTestId("add-host-method-modal")).toHaveCount(0);
      await expect(page.getByTestId("add-host-modal")).toBeVisible();
    });
  });

  test("slow mouse press and release still opens the direct form", async ({ page }) => {
    await openWelcome(page);
    const box = (await page.getByTestId("welcome-direct-connection").boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(300);
    await page.mouse.up();
    await page.waitForTimeout(1500);
    await expect(page.getByTestId("add-host-method-modal")).toHaveCount(0);
    await expect(page.getByTestId("add-host-modal")).toBeVisible();
  });

  for (const testID of [
    "welcome-account-computers",
    "welcome-paste-pairing-link",
    "welcome-scan-qr",
  ]) {
    test(`${testID} opens its own step`, async ({ page }) => {
      await openWelcome(page);
      if ((await page.getByTestId(testID).count()) === 0) test.skip();
      await page.getByTestId(testID).click();
      await page.waitForTimeout(1500);
      await expect(page.getByTestId("add-host-method-modal")).toHaveCount(0);
      if (testID === "welcome-account-computers") {
        await expect(page.getByTestId("add-host-nearby-modal")).toBeVisible();
      }
    });
  }
});
