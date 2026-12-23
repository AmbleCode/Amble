import path from "node:path";
import { expect, test } from "../support/fixtures";
import { gotoAppShell, openSettings } from "../support/helpers/app";
import {
  openSettingsHost,
  openSettingsHostSection,
  expectSettingsHeader,
} from "../support/helpers/settings";
import { getServerId } from "../support/helpers/server-id";

test.use({
  e2eDaemonConfig: { daemon: { autoUpdateProviderClis: false } },
  e2eDaemonEnvironment: {
    NODE_OPTIONS: [process.env.NODE_OPTIONS, "--conditions=source"].filter(Boolean).join(" "),
  },
});

test("shows automatic provider updates under AI & agents, not Overview", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1320 });
  await gotoAppShell(page);
  await openSettings(page);
  await openSettingsHost(page, getServerId());
  await expectSettingsHeader(page, "Daemon");
  const toggle = page.getByRole("switch", { name: "Automatically update provider CLIs" });
  await expect(page.getByTestId("host-options-settings")).toBeVisible();
  await expect(toggle).toHaveCount(0);
  await openSettingsHostSection(page, getServerId(), "providers");
  await expect(toggle).toBeVisible();
  await expect(toggle).toBeEnabled();
  await expect(toggle).not.toBeChecked();
  await toggle.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: path.resolve("output/provider-auto-updates/providers-desktop.png"),
    animations: "disabled",
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await toggle.scrollIntoViewIfNeeded();
  await page.screenshot({
    path: path.resolve("output/provider-auto-updates/providers-compact.png"),
    animations: "disabled",
  });
});
