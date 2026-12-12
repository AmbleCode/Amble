import { expect, test } from "../support/fixtures";
import { gotoAppShell, openSettings } from "../support/helpers/app";
import { daemonWsRoutePattern } from "../support/helpers/daemon-port";
import { getServerId } from "../support/helpers/server-id";
import { openSettingsHost, openSettingsHostSection } from "../support/helpers/settings";

// Test-only public metadata. No extension code or third-party images are loaded.
const registry = {
  schemaVersion: 1,
  revision: 1,
  extensions: [
    {
      id: "example.tools",
      name: "Example Tools for a Longer Project Workspace",
      summary: "Test-only workspace tools with a longer description for compact layouts.",
      author: "Example author",
      repository: "https://github.com/example/tools",
      commit: "1".repeat(40),
      directory: "packages/tools",
      version: "1.2.3",
      license: { id: "MIT", path: "LICENSE" },
      compatibility: {
        testedAmbleVersions: ["0.1.1"],
        platforms: ["windows", "linux"],
        evidence: "docs/compatibility.md",
      },
      permissions: ["Reads files from the approved project."],
      installation: "INSTALL.md",
      security: "SECURITY.md",
      screenshots: ["images/preview.png"],
      status: "listed",
    },
  ],
};

function withoutPluginKinds(message: string): string {
  const envelope = JSON.parse(message);
  const payload = envelope.message?.payload;
  if (payload?.status !== "server_info") return message;
  delete payload.features?.pluginKinds;
  return JSON.stringify(envelope);
}

test("Extensions keeps navigation, filtering, details and registry recovery at desktop and compact widths", async ({
  page,
}, testInfo) => {
  test.setTimeout(120_000);
  let response: "populated" | "unavailable" | "empty" = "populated";
  await page.route(
    "https://raw.githubusercontent.com/AmbleCode/extensions/main/extensions.json",
    async (route) => {
      if (response === "unavailable") return route.abort("failed");
      await route.fulfill({
        contentType: "text/plain",
        body: JSON.stringify(response === "empty" ? { ...registry, extensions: [] } : registry),
      });
    },
  );
  // The Extensions catalogue is what hosts without typed plugin kinds show. Newer hosts
  // show the Plugins gallery at this address, so present the host as an older one.
  await page.routeWebSocket(daemonWsRoutePattern(), (ws) => {
    const server = ws.connectToServer();
    ws.onMessage((message) => server.send(message));
    server.onMessage((message) =>
      ws.send(typeof message === "string" ? withoutPluginKinds(message) : message),
    );
  });
  await page.setViewportSize({ width: 1280, height: 1000 });
  await gotoAppShell(page);
  await openSettings(page);
  await openSettingsHost(page, getServerId());
  // Hosts that list extensions inside Plugins hide the Extensions row; its page stays linked.
  await openSettingsHostSection(page, getServerId(), "extensions");
  await expect(page).toHaveURL(/\/settings\/hosts\/[^/]+\/extensions$/);

  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 1000 });
    const search = page.getByRole("textbox", { name: "Search extensions", exact: true });
    await expect(search).toBeVisible();
    await expect(page.getByText("VSCodium IDE", { exact: true })).toBeVisible();
    await expect
      .poll(() =>
        page
          .getByTestId("vscodium-icon")
          .locator("img")
          .evaluate((image) => {
            const icon = image as HTMLImageElement;
            return icon.complete && icon.naturalWidth === 128;
          }),
      )
      .toBe(true);
    const details = page.getByRole("button", {
      name: `View details: ${registry.extensions[0].name}`,
    });
    await expect(details).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath(`extensions-${width}-list.png`) });
    await search.fill("MIT");
    await details.click();
    await expect(page.getByText("Tested Amble versions: 0.1.1", { exact: true })).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Install unavailable", exact: true }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Security information", exact: true }),
    ).toBeVisible();
    await page.screenshot({
      path: testInfo.outputPath(`extensions-${width}-details.png`),
      fullPage: true,
    });
    const screenshotLink = page.getByRole("button", { name: "Screenshot 1", exact: true });
    await screenshotLink.scrollIntoViewIfNeeded();
    await expect(screenshotLink).toBeInViewport();
    await page.screenshot({ path: testInfo.outputPath(`extensions-${width}-documents.png`) });
    await page.getByRole("button", { name: "Back to extensions", exact: true }).click();
    await expect(search).toHaveValue("MIT");
    await page.getByRole("button", { name: "iOS", exact: true }).click();
    await expect(page.getByText("No matching community extensions", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Clear filters", exact: true }).click();
    await expect(search).toHaveValue("");
    await expect(details).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      width,
    );
  }

  response = "unavailable";
  await page.reload();
  await expect(page.getByText("Extension registry unavailable", { exact: true })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("extensions-390-unavailable.png") });
  response = "empty";
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(page.getByText("VSCodium IDE", { exact: true })).toBeVisible();
  await expect(page.getByText("Extension registry unavailable", { exact: true })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("extensions-390-empty-community.png") });
});
