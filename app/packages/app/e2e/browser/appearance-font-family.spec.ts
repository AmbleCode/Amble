// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, test } from "../support/fixtures";
import type { Page } from "@playwright/test";
import { chooseCustomFont, openSettingsSection } from "../support/helpers/settings";

async function openAppearance(page: Page) {
  await page.goto("/settings");
  await openSettingsSection(page, "appearance");
}

const ROWS = [
  ["Code font family", "settings-appearance-font-code-font-trigger"],
  ["Interface font family", "settings-appearance-font-interface-font-trigger"],
] as const;

test("keeps settings usable while choosing code and interface font families", async ({
  page,
}, testInfo) => {
  await openAppearance(page);

  for (const [name, triggerId] of ROWS) {
    await test.step(`reject an unfinished quote in ${name}`, async () => {
      const trigger = page.getByTestId(triggerId);
      await chooseCustomFont(page, name, "'Fira Code', monospace");
      await expect(trigger).toContainText("Fira Code");

      await chooseCustomFont(page, name, "'foo");
      await expect(trigger).toContainText("Fira Code");
      await expect(page.getByRole("button", { name: "Appearance", exact: true })).toBeInViewport();
      await expect(page.getByText("Theme", { exact: true }).first()).toHaveCSS("font-size", "12px");

      await page.screenshot({ path: testInfo.outputPath(`rejected-${name}.png`) });
      await page.reload();
      await expect(trigger).toContainText("Fira Code");
      await expect(page.getByRole("button", { name: "Appearance", exact: true })).toBeInViewport();
    });
  }
});

test("opens settings with defaults when a malformed font was already saved", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem(
      "@amble:app-settings",
      JSON.stringify({ monoFontFamily: "'foo", uiFontFamily: '"foo' }),
    );
  });
  await openAppearance(page);
  for (const [, triggerId] of ROWS) {
    await expect(page.getByTestId(triggerId)).toContainText("System default");
  }
  await expect(page.getByRole("button", { name: "Appearance", exact: true })).toBeInViewport();
  await expect(page.getByText("Theme", { exact: true }).first()).toHaveCSS("font-size", "12px");
});
