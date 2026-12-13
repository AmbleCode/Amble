// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { ACP_PROVIDER_ICON_SVGS } from "../../src/assets/acp-provider-icons";
import { expect, test, type Page } from "../support/fixtures";
import type { Locator, TestInfo } from "@playwright/test";
import { gotoAppShell, openSettings } from "../support/helpers/app";
import { getServerId } from "../support/helpers/server-id";
import {
  findAcpCatalogProvider,
  openAddProvider,
  openSettingsHost,
  openSettingsHostSection,
} from "../support/helpers/settings";

async function openProviderCatalog(page: Page, viewport?: { width: number; height: number }) {
  await gotoAppShell(page);
  await openSettings(page);
  await openSettingsHost(page, getServerId());
  await openSettingsHostSection(page, getServerId(), "providers");
  if (viewport) await page.setViewportSize(viewport);
  await openAddProvider(page);
}

async function expectProviderArtwork(
  page: Page,
  testInfo: TestInfo,
  id: "devin" | "hermes" | "kiro",
  name: string,
) {
  await findAcpCatalogProvider(page, name);
  // Catalog tiles have no semantic role of their own; scope artwork to the named provider's tile.
  const icon = page.getByTestId(`provider-catalog-tile-${id}`).locator("svg").first();
  await expect(icon).toBeVisible();
  await expect.soft(icon).toHaveAttribute("width", "24");
  const expectedPaths = await page.evaluate((xml) => {
    const document = new DOMParser().parseFromString(xml, "image/svg+xml");
    return Array.from(document.querySelectorAll("path"), (path) => path.getAttribute("d")!);
  }, ACP_PROVIDER_ICON_SVGS[id]);
  await expect(icon.locator("path")).toHaveCount(expectedPaths.length);
  for (const [index, path] of expectedPaths.entries()) {
    await expect(icon.locator("path").nth(index)).toHaveAttribute("d", path);
  }
  await page.screenshot({ path: testInfo.outputPath(`${id}-catalog.png`) });
}

test("#7087: the provider catalog shows Devin, Hermes, and Kiro artwork", async ({
  page,
}, testInfo) => {
  await openProviderCatalog(page);
  await expectProviderArtwork(page, testInfo, "devin", "Devin CLI");
  await expectProviderArtwork(page, testInfo, "hermes", "Hermes");
  await expectProviderArtwork(page, testInfo, "kiro", "Kiro CLI");
});

async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("The catalog tile part is not on screen");
  return box;
}

test("a phone's catalog tile keeps artwork, name and Add side by side", async ({ page }) => {
  await openProviderCatalog(page, { width: 390, height: 844 });
  await findAcpCatalogProvider(page, "Kiro CLI");

  const tile = page.getByTestId("provider-catalog-tile-kiro");
  const icon = await boxOf(tile.locator("svg").first());
  const name = await boxOf(tile.getByText("Kiro CLI", { exact: true }));
  const add = await boxOf(tile.getByTestId("install-provider-kiro"));
  expect(icon.x + icon.width).toBeLessThan(name.x);
  expect(name.x + name.width).toBeLessThanOrEqual(add.x);
  expect(add.x + add.width).toBeLessThanOrEqual(390);
});
