// Test case adapted from Hermes Conduit (MIT), github.com/kaishi00/hermes-conduit,
// ConduitUITests/WindowBackgroundPictureUITests.swift (testCardWithAPictureSetStillTakesTaps),
// as pinned by Amble's snapshot fdc72271.
// Copyright (c) 2026 Hermes Conduit
// Changes for Amble: a Playwright test against Settings > Appearance, with a generated picture.
import { expect, test } from "../support/fixtures";
import { openSettingsSection } from "../support/helpers/settings";

const PICTURE = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAgAAAAQCAIAAACk6KkqAAAAFElEQVR4nGPg4hHAihhGJQQGQAIA12ITAfIBg1EAAAAASUVORK5CYII=",
  "base64",
);

test("the Background card still takes taps with a picture set", async ({ page }) => {
  // A dark picture under the dark theme reads at once, so picking it applies it.
  await page.addInitScript(() => {
    localStorage.setItem("@paseo:app-settings", JSON.stringify({ theme: "dark" }));
  });
  await page.goto("/settings");
  await openSettingsSection(page, "appearance");
  const kind = page.getByTestId("app-background-kind");
  const choose = page.getByTestId("app-background-choose");
  const pick = async () => {
    const chooser = page.waitForEvent("filechooser");
    await choose.click();
    await (await chooser).setFiles({ name: "tall.png", mimeType: "image/png", buffer: PICTURE });
    await expect(page.getByTestId("app-background-layer")).toBeAttached();
  };

  await kind.getByText("Image", { exact: true }).click();
  await pick();
  await kind.getByText("Solid", { exact: true }).click();
  await expect(choose).toHaveCount(0);
  await kind.getByText("Image", { exact: true }).click();
  await expect(choose).toBeVisible();
  await pick();
  await page.getByTestId("app-background-remove").click();
  await expect(page.getByTestId("app-background-remove")).toHaveCount(0);
  await expect(page.getByTestId("app-background-layer")).toHaveCount(0);
});
