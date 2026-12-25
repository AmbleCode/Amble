// Amble's own end-to-end test for Settings > Appearance > Background.
import { expect, test } from "../support/fixtures";
import { openSettingsSection } from "../support/helpers/settings";

test("a background shows behind Amble, warns when text is hard to read, and survives a reload", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    if (localStorage.getItem("@amble:background-test-seeded")) return;
    localStorage.setItem("@amble:app-settings", JSON.stringify({ theme: "dark" }));
    localStorage.setItem("@amble:background-test-seeded", "1");
  });
  await page.goto("/settings");
  await openSettingsSection(page, "appearance");
  const layer = page.getByTestId("app-background-layer");
  const kind = page.getByTestId("app-background-kind");
  await expect(kind).toBeVisible();
  await expect(layer).toHaveCount(0);

  await test.step("A solid, blended so it never takes clicks", async () => {
    await kind.getByText("Solid", { exact: true }).click();
    await expect(page.getByTestId("app-background-check-ok")).toBeVisible();
    await expect(layer).toHaveCSS("mix-blend-mode", "lighten");
    await expect(layer).toHaveCSS("pointer-events", "none");
  });

  await test.step("A pick that doesn't read is only previewed until applied anyway", async () => {
    await page.getByTestId("app-background-solid-hex").fill("#FFFFFF");
    await expect(page.getByTestId("app-background-check-red")).toBeVisible();
    await expect(layer).toHaveCount(0);
    await page.getByTestId("app-background-anyway").click();
    await expect(layer).toBeAttached();
    await page.reload();
    await expect(layer).toBeAttached();
  });

  await test.step("A safer shade reads", async () => {
    await page.getByTestId("app-background-safer").click();
    await expect(page.getByTestId("app-background-check-ok")).toBeVisible();
  });

  await test.step("A gradient preset, a glow, then none", async () => {
    await kind.getByText("Gradient", { exact: true }).click();
    await page.getByTestId("app-background-preset-forest").click();
    await expect(page.getByTestId("app-background-check-ok")).toBeVisible();
    await kind.getByText("Glow", { exact: true }).click();
    await expect(layer).toHaveCSS("opacity", "0.18");
    await kind.getByText("None", { exact: true }).click();
    await expect(layer).toHaveCount(0);
  });
});
