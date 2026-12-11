// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, test } from "../support/fixtures";
import { startIsolatedHostDaemon } from "../support/helpers/isolated-host-daemon";
import { gotoAppShell, openSettings } from "../support/helpers/app";
import { openSettingsHost, selectSettingsHost } from "../support/helpers/settings";
import { addConnectedHostAndReload } from "../support/helpers/hosts";
test("browser paired access retains local pairing and relay boundaries", async ({ page }) => {
  const daemon = await startIsolatedHostDaemon("pair-device-browser-relay-off", {
    mutableRelay: { enabled: false },
  });
  try {
    await gotoAppShell(page);
    await expect(page.getByTestId("sidebar-account-menu")).toBeVisible();
    await addConnectedHostAndReload(page, {
      serverId: daemon.serverId,
      label: "Browser pairing host",
      port: daemon.port,
    });
    await openSettings(page);
    // The host picker lives inside the initially collapsed Computers scope.
    await expect(page.getByTestId("settings-scope-computer")).toBeVisible();
    if (!(await page.getByTestId("settings-host-picker").isVisible())) {
      await page.getByTestId("settings-scope-computer").click();
    }
    await selectSettingsHost(page, daemon.serverId);
    await openSettingsHost(page, daemon.serverId);
    // The destination stays reachable; relay activation and local enrollment
    // remain with the trusted desktop owner even when remote controls are supported.
    await expect(page.getByTestId("settings-host-section-pair-device")).toBeVisible();
    await page.getByTestId("settings-host-section-pair-device").click();
    await expect(page.getByTestId("host-pair-device-page")).toBeVisible();
    await expect(page.getByTestId("pair-device-access-section")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Enable relay/i })).toHaveCount(0);
    await expect(page.getByText(/Enable relay/i)).toHaveCount(0);
  } finally {
    await daemon.close();
  }
});
