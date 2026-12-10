import { expect, test, metroTest } from "../support/fixtures";
import type { Page } from "@playwright/test";

/** Appearance shows every theme as a radio tile named after the theme. */
function themeTile(page: Page, label: string) {
  return page
    .getByRole("radiogroup", { name: "Theme", exact: true })
    .filter({ visible: true })
    .first()
    .getByRole("radio", { name: label, exact: true });
}

async function expectSelectedTheme(page: Page, label: string) {
  await expect(themeTile(page, label)).toHaveAttribute("aria-checked", "true", {
    timeout: 30_000,
  });
}

const colours = [
  { name: "forest", label: "Forest", background: "rgb(25, 35, 29)" },
  { name: "teal", label: "Teal", background: "rgb(22, 37, 41)" },
  { name: "plum", label: "Plum", background: "rgb(35, 28, 43)" },
  { name: "rose", label: "Rose", background: "rgb(43, 28, 35)" },
  { name: "amber", label: "Amber", background: "rgb(40, 34, 24)" },
] as const;

for (const width of [1280, 390]) {
  test(`selects and restores colour themes at ${width}px`, async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.addInitScript(() => {
      if (!sessionStorage.getItem("theme-colours-seeded")) {
        localStorage.setItem(
          "@paseo:app-settings",
          JSON.stringify({ theme: "dark", experienceMode: "developer" }),
        );
        sessionStorage.setItem("theme-colours-seeded", "1");
      }
    });
    await page.goto("/settings/appearance");
    await expectSelectedTheme(page, "Dark");

    for (const { name, label, background } of colours) {
      const item = themeTile(page, label);
      await item.scrollIntoViewIfNeeded();
      await expect(item).toBeVisible();
      await item.click();
      await expectSelectedTheme(page, label);
      await expect
        .poll(() =>
          page.evaluate(() => JSON.parse(localStorage.getItem("@paseo:app-settings")!).theme),
        )
        .toBe(name);

      const preview = page
        .getByTestId("appearance-code-preview")
        .filter({ visible: true })
        .first()
        .locator("..");
      await preview.scrollIntoViewIfNeeded();
      // Verify the live preview uses the chosen palette, beyond the persisted label.
      await expect(preview).toHaveCSS("background-color", background);
      await expect(preview).toContainText("formatPrice");
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      );
      await page.screenshot({ path: testInfo.outputPath(`${name}-${width}.png`) });

      await page.reload();
      await expectSelectedTheme(page, label);
      await expect(preview).toHaveCSS("background-color", background);
    }

    // The tiles work from the keyboard.
    const system = themeTile(page, "System");
    await system.scrollIntoViewIfNeeded();
    await system.focus();
    await page.screenshot({ path: testInfo.outputPath(`picker-${width}.png`) });
    await page.keyboard.press("Enter");
    await expectSelectedTheme(page, "System");
  });
}

for (const { width, height } of [
  { width: 1280, height: 300 },
  { width: 390, height: 480 },
]) {
  metroTest(
    `scrolls the theme tiles and retains Pure black at ${width}px`,
    async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height });
      await page.addInitScript(() => {
        if (!sessionStorage.getItem("black-theme-seeded")) {
          localStorage.setItem(
            "@paseo:app-settings",
            JSON.stringify({ theme: "pureBlack", experienceMode: "developer" }),
          );
          sessionStorage.setItem("black-theme-seeded", "1");
        }
      });
      await page.goto("/settings/appearance");
      await expectSelectedTheme(page, "Pure black");
      // Every tile is reachable in a short window by scrolling the settings page.
      const amber = themeTile(page, "Amber");
      await amber.scrollIntoViewIfNeeded();
      await expect(amber).toBeInViewport();
      await page.screenshot({ path: testInfo.outputPath(`scroll-bottom-${width}.png`) });
      const black = themeTile(page, "Pure black");
      await black.scrollIntoViewIfNeeded();
      await expect(black).toBeInViewport();
      await expect(black).toHaveText("Pure black");
      await page.screenshot({ path: testInfo.outputPath(`black-list-${width}.png`) });
      await themeTile(page, "Dark").click();
      await expectSelectedTheme(page, "Dark");
      await black.click();
      await page.reload();
      await expectSelectedTheme(page, "Pure black");
      expect(
        await page.evaluate(() => JSON.parse(localStorage.getItem("@paseo:app-settings")!).theme),
      ).toBe("pureBlack");
    },
  );
}
