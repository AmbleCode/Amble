// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, test } from "../../app/e2e/support/fixtures";
import {
  startIsolatedHostDaemon,
  type IsolatedHostDaemon,
} from "../../app/e2e/support/helpers/isolated-host-daemon";
import {
  expectNoRelayActivation,
  openPairDeviceFromHome,
  openPairDeviceModal,
  prepareLocalPairingHost,
  switchPairDeviceToHost,
} from "../../app/e2e/support/helpers/pair-device";

test.describe("device pairing with relay disabled", () => {
  let localDaemon: IsolatedHostDaemon;
  let remoteDaemon: IsolatedHostDaemon;

  test.beforeAll(async () => {
    [localDaemon, remoteDaemon] = await Promise.all([
      startIsolatedHostDaemon("pair-device-relay-off", {
        mutableRelay: { enabled: false },
      }),
      startIsolatedHostDaemon("pair-device-remote", {
        mutableRelay: { enabled: false },
      }),
    ]);
  });

  test.afterAll(async () => {
    await Promise.all([localDaemon.close(), remoteDaemon.close()]);
  });

  test("opens the settings pairing workflow without relay activation", async ({ page }) => {
    await prepareLocalPairingHost(page, localDaemon);
    await openPairDeviceModal(page);
    await expectNoRelayActivation(page);
  });

  test("opens the full settings pairing workflow from the home screen", async ({ page }) => {
    await prepareLocalPairingHost(page, localDaemon);
    await openPairDeviceFromHome(page);
    const modal = page.getByTestId("open-project-pair-device-modal");
    await expect(modal.getByTestId("pair-device-access-section")).toBeVisible();
    await expectNoRelayActivation(page);
  });

  test("switching to a remote host keeps local management and relay activation off", async ({
    page,
  }) => {
    await prepareLocalPairingHost(page, localDaemon, [
      {
        serverId: remoteDaemon.serverId,
        label: "Remote pairing host",
        endpoint: `127.0.0.1:${remoteDaemon.port}`,
      },
    ]);
    await switchPairDeviceToHost(page, remoteDaemon.serverId);
    await expect(page.getByTestId("pair-device-host-unavailable")).toBeVisible();
    await expectNoRelayActivation(page);
  });
});
