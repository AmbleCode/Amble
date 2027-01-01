import path from "node:path";
import { expect, type Page } from "../support/fixtures";
import {
  LISTING,
  test,
  installFromPage,
  openDirectory,
  openListingPage,
} from "../support/helpers/plugin-directory";

/** An iPhone-sized window with touch, so presses are taps and not mouse clicks. */
const PHONE = { width: 390, height: 844 };

test.use({ hasTouch: true });

async function capture(page: Page, name: string) {
  const dir = process.env.PASEO_CAPTURE_DIR;
  if (!dir) return;
  await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(dir, `${name}.png`) });
}

test("a plugin's page is readable and works by touch on a phone", async ({
  page,
  directoryHost,
}) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 1280, height: 960 });
  await openDirectory(page, directoryHost);
  await openListingPage(page);
  await installFromPage(page);
  await capture(page, "desktop");
  await page.setViewportSize({ width: 820, height: 1180 });
  await capture(page, "tablet");
  await page.setViewportSize(PHONE);
  await capture(page, "phone");

  // The name keeps its line, and each switch is named on screen.
  const name = page.getByTestId("plugin-page-name").filter({ visible: true });
  await expect(name).toHaveText(LISTING.name);
  const nameBox = (await name.boundingBox())!;
  expect(nameBox.width).toBeGreaterThan(100);
  expect(nameBox.height).toBeLessThan(40);
  await expect(page.getByText("Enabled", { exact: true }).filter({ visible: true })).toBeVisible();
  await expect(
    page.getByText("Update automatically", { exact: true }).filter({ visible: true }),
  ).toBeVisible();

  const autoUpdate = page.getByTestId("plugin-auto-update").filter({ visible: true });
  const before = await autoUpdate.getAttribute("aria-checked");
  await autoUpdate.tap();
  await expect(autoUpdate).not.toHaveAttribute("aria-checked", before!);

  for (const tab of ["scorecard", "updates", "details", "overview"]) {
    const segment = page.getByTestId(`plugin-page-tab-${tab}`).filter({ visible: true });
    await segment.tap();
    await expect(segment).toHaveAttribute("aria-selected", "true");
    await capture(page, `phone-tab-${tab}`);
  }

  await page.getByTestId("plugin-actions-directory-example").filter({ visible: true }).tap();
  await expect(page.getByText("Documentation", { exact: true })).toBeVisible();
  await capture(page, "phone-menu");
});
