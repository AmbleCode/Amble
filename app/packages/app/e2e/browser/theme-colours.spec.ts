import { expect, test, metroTest } from "../support/fixtures";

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
    const selector = page.getByTestId("settings-theme-selector").filter({ visible: true }).first();
    await expect(selector).toHaveAccessibleName("Theme: Dark", { timeout: 30_000 });

    for (const { name, label, background } of colours) {
      await selector.click();
      const item = page
        .getByTestId(`settings-theme-option-${name}`)
        .filter({ visible: true })
        .first();
      await item.scrollIntoViewIfNeeded();
      await expect(item).toBeVisible();
      await item.click();
      await expect(selector).toHaveAccessibleName(`Theme: ${label}`);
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
      await expect(selector).toHaveAccessibleName(`Theme: ${label}`, { timeout: 30_000 });
      await expect(preview).toHaveCSS("background-color", background);
    }

    await selector.scrollIntoViewIfNeeded();
    await selector.focus();
    await page.keyboard.press("Enter");
    const system = page.getByTestId("settings-theme-option-auto").filter({ visible: true }).first();
    await system.scrollIntoViewIfNeeded();
    await expect(system).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`picker-${width}.png`) });
    await system.click();
    await expect(selector).toHaveAccessibleName("Theme: System");
  });
}

for (const { width, height } of [
  { width: 1280, height: 300 },
  { width: 390, height: 480 },
]) {
  metroTest(
    `scrolls the theme list and retains Black at ${width}px`,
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
      const selector = page
        .getByTestId("settings-theme-selector")
        .filter({ visible: true })
        .first();
      await expect(selector).toHaveAccessibleName("Theme: Black", { timeout: 30_000 });
      await selector.click();
      const menu = page.locator('[data-menu-surface="true"]').filter({ visible: true }).first();
      await expect(menu).toBeVisible();
      await expect
        .poll(() =>
          menu.evaluate((element) => {
            let current: Element | null = element;
            while (current) {
              if (Number(getComputedStyle(current).opacity) < 1) return false;
              current = current.parentElement;
            }
            return true;
          }),
        )
        .toBe(true);

      const scrollState = () =>
        menu.evaluate((element) => {
          const viewport = Array.from(element.querySelectorAll<HTMLElement>("div")).find(
            (candidate) =>
              ["auto", "scroll"].includes(getComputedStyle(candidate).overflowY) &&
              candidate.scrollHeight > candidate.clientHeight,
          );
          if (!viewport) return null;
          return {
            top: viewport.scrollTop,
            height: viewport.clientHeight,
            content: viewport.scrollHeight,
          };
        });
      await expect.poll(scrollState).not.toBeNull();
      expect((await scrollState())!.content).toBeGreaterThan((await scrollState())!.height);
      const menuBounds = (await menu.boundingBox())!;
      expect(menuBounds.y).toBeGreaterThanOrEqual(0);
      expect(menuBounds.y + menuBounds.height).toBeLessThanOrEqual(height);
      await menu.hover();
      await page.mouse.wheel(0, 1000);
      await expect.poll(async () => (await scrollState())!.top).toBeGreaterThan(0);
      const amber = page
        .getByTestId("settings-theme-option-amber")
        .filter({ visible: true })
        .first();
      await expect
        .poll(async () => {
          const bounds = (await amber.boundingBox())!;
          return (
            bounds.y >= menuBounds.y && bounds.y + bounds.height <= menuBounds.y + menuBounds.height
          );
        })
        .toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`scroll-bottom-${width}.png`) });
      await page.mouse.wheel(0, -1000);
      await expect.poll(async () => (await scrollState())!.top).toBe(0);
      const black = page
        .getByTestId("settings-theme-option-pureBlack")
        .filter({ visible: true })
        .first();
      await expect(black).toHaveText("Black");
      await expect(page.getByText("Pure black", { exact: true })).toHaveCount(0);
      await black.scrollIntoViewIfNeeded();
      await page.screenshot({ path: testInfo.outputPath(`black-list-${width}.png`) });
      await black.click();
      await page.reload();
      await expect(selector).toHaveAccessibleName("Theme: Black", { timeout: 30_000 });
      expect(
        await page.evaluate(() => JSON.parse(localStorage.getItem("@paseo:app-settings")!).theme),
      ).toBe("pureBlack");
    },
  );
}
