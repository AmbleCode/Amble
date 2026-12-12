import path from "node:path";
import { expect, test } from "../support/fixtures";
import { gotoAppShell, openSettings } from "../support/helpers/app";
import { openSettingsHost, expectSettingsHeader } from "../support/helpers/settings";
import { getServerId } from "../support/helpers/server-id";

test.use({
  e2eDaemonConfig: { daemon: { autoUpdateProviderClis: false } },
  e2eDaemonEnvironment: {
    NODE_OPTIONS: [process.env.NODE_OPTIONS, "--conditions=source"].filter(Boolean).join(" "),
  },
});

test("shows automatic provider updates in the computer Overview", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1320 });
  await gotoAppShell(page);
  await openSettings(page);
  await openSettingsHost(page, getServerId());
  await expectSettingsHeader(page, "Daemon");
  const toggle = page.getByRole("switch", { name: "Automatically update provider CLIs" });
  await expect(toggle).toBeVisible();
  await expect(toggle).toBeEnabled();
  await expect(toggle).not.toBeChecked();
  const options = page.getByTestId("host-options-settings");
  await expect(options.getByTestId("locked-host-settings")).toBeVisible();
  await expect(options.getByTestId("web-access-settings")).toBeVisible();
  // Provider updates sit with the other start-up and lifecycle settings, above the access options.
  await expect(
    page
      .getByTestId("host-lifecycle-settings")
      .getByRole("switch", { name: "Automatically update provider CLIs" }),
  ).toBeVisible();
  await toggle.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: path.resolve("output/provider-auto-updates/overview-desktop.png"),
    animations: "disabled",
  });
  await options.screenshot({
    path: path.resolve("output/provider-auto-updates/overview-options.png"),
    animations: "disabled",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await toggle.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: path.resolve("output/provider-auto-updates/overview-compact.png"),
    animations: "disabled",
  });
  await page.getByTestId("network-advanced-details").scrollIntoViewIfNeeded();
  await page.screenshot({
    path: path.resolve("output/provider-auto-updates/overview-network-compact.png"),
    animations: "disabled",
  });
});
