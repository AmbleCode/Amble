// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { createHostClient } from "@getpaseo/client/node";
import { expect, test } from "../support/fixtures";
import { startIsolatedHostDaemon } from "../support/helpers/isolated-host-daemon";
import { gotoAppShell, openSettings } from "../support/helpers/app";
import { openSettingsHost, selectSettingsHost } from "../support/helpers/settings";
import { addConnectedHostAndReload } from "../support/helpers/hosts";
import {
  expandConnectedClientRow,
  expectCompletePairingQr,
  expectConnectedClientRow,
  expectPairingOffer,
  expectRelayConsent,
  openDevicesPage,
  openPairDeviceModal,
  preparePairingHost,
  returnFromRelayToWaysToConnect,
} from "../support/helpers/pair-device";
// Paseo's Tailscale tests are left out: Amble has no Tailscale switch (it opens a raw TCP listener).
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
    await expect(page.getByTestId("settings-host-section-devices")).toBeVisible();
    await page.getByTestId("settings-host-section-devices").click();
    await expect(page.getByTestId("remote-paired-device-access")).toBeVisible();
    await expect(page.getByTestId("pair-device-access-section")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Enable relay/i })).toHaveCount(0);
    await expect(page.getByText(/Enable relay/i)).toHaveCount(0);
  } finally {
    await daemon.close();
  }
});

test("lists connected clients with scopes and navigates Pair a device → Relay → Back", async ({
  page,
}) => {
  const daemon = await startIsolatedHostDaemon("pair-device-connected-clients", {
    mutableRelay: { enabled: true },
  });
  const viewer = createHostClient(`127.0.0.1:${daemon.port}`, {
    clientId: "cid_e2e_phone_viewer",
    clientType: "mobile",
    appVersion: "0.18.1",
    clientInfo: { name: "Test Phone", platform: "ios" },
    sessionPermissions: ["daemon.read", "workspace.read"],
    reconnect: { enabled: false },
  });
  try {
    await openDevicesPage(page, daemon);
    await expectConnectedClientRow(page, /^Chrome on /, "Full access");
    await expandConnectedClientRow(page, /^Chrome on /);
    const card = page.getByTestId("devices-connected-clients-card");
    await expect(card.getByText("IP address", { exact: true })).toBeVisible();
    await expect(card.getByText("127.0.0.1", { exact: true })).toBeVisible();
    await expect(card.getByText("access.manage", { exact: true })).toHaveCount(0);

    await viewer.connect();
    await expectConnectedClientRow(page, "Test Phone", "Read-only");
    await expandConnectedClientRow(page, "Test Phone");
    await expect(card.getByText("daemon.read", { exact: true })).toBeVisible();
    await expect(card.getByText("workspace.read", { exact: true })).toBeVisible();

    await openPairDeviceModal(page);
    await expectPairingOffer(page);
    await returnFromRelayToWaysToConnect(page);

    await test.step("keeps the pairing QR code inside its compact tile", async () => {
      await page.keyboard.press("Escape");
      await page.setViewportSize({ width: 320, height: 568 });
      await openPairDeviceModal(page);
      await expectPairingOffer(page);
      await expectCompletePairingQr(page);
    });
  } finally {
    await viewer.close();
    await daemon.close();
  }
});

test("opens relay consent in browser web", async ({ page }) => {
  const daemon = await startIsolatedHostDaemon("pair-device-browser-relay-off", {
    mutableRelay: { enabled: false },
  });
  try {
    await preparePairingHost(page, daemon);
    await openPairDeviceModal(page);
    await expectRelayConsent(page);
  } finally {
    await daemon.close();
  }
});
