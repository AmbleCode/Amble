import { expect, test } from "../support/fixtures";

for (const [width, experienceMode] of [
  [1280, "developer"],
  [390, "guided"],
] as const) {
  test(`Appearance indicator search reveals tracking and retains it after reload (${experienceMode}, ${width}px)`, async ({
    page,
  }, testInfo) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.addInitScript((mode) => {
      if (localStorage.getItem("@lyre:indicator-appearance-test-seeded")) return;
      localStorage.setItem(
        "@paseo:app-settings",
        JSON.stringify({ experienceMode: mode, theme: "dark" }),
      );
      localStorage.setItem("@lyre:indicator-appearance-test-seeded", "true");
    }, experienceMode);
    await page.goto("/settings");
    await page.getByTestId("settings-search-input").fill("indicator");
    await page.getByTestId("settings-search-result-app-appearance").click();
    const indicator = page.getByTestId("settings-appearance-indicator");
    const tracks = indicator.getByRole("button", { name: "Tracks: Context & usage" });
    await expect(tracks).toBeFocused();
    await expect(tracks).toBeInViewport({ ratio: 1 });
    if (experienceMode === "guided") {
      await expect(page.getByTestId("settings-appearance-fonts")).toBeHidden();
    }
    await tracks.click();
    await page.getByRole("menuitem", { name: "Context", exact: true }).click();
    await expect(indicator.getByRole("button", { name: "Tracks: Context" })).toBeVisible();
    await expect(indicator).toContainText("The ring and number show conversation context used.");
    await page.reload();
    await expect(indicator.getByRole("button", { name: "Tracks: Context" })).toBeVisible();
    await indicator.getByRole("button", { name: "Tracks: Context" }).click();
    await page.getByRole("menuitem", { name: "Usage", exact: true }).click();
    await expect(indicator).toContainText(
      "The ring and number show this agent's weekly account usage.",
    );
    await page.reload();
    await expect(indicator.getByRole("button", { name: "Tracks: Usage" })).toBeVisible();
    await indicator.screenshot({ path: testInfo.outputPath(`indicator-appearance-${width}.png`) });
  });
}
