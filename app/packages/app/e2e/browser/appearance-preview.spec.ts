import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";

test("Appearance preview gives prose and code a readable area at desktop and phone widths", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await gotoAppShell(page);
    await page.goto("/settings/appearance");
    const code = page.getByTestId("appearance-code-preview").filter({ visible: true }).first();
    await expect(code).toBeVisible({ timeout: 30_000 });
    await code.scrollIntoViewIfNeeded();
    const preview = code.locator("..");
    const box = await preview.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.width).toBeGreaterThan(width === 390 ? 280 : 500);
    await expect(preview).toContainText("formatPrice");
    await preview.screenshot({ path: testInfo.outputPath(`appearance-preview-${width}.png`) });
    if (width === 390) {
      const scroll = await code.evaluate((element) => ({
        viewport: element.clientWidth,
        content: element.scrollWidth,
      }));
      expect(scroll.content).toBeGreaterThan(scroll.viewport);
    }
  }
});
