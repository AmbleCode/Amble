import { test, expect } from "../support/fixtures";
import type { Page } from "@playwright/test";
import { openSettings } from "../support/helpers/app";
import {
  addConnectedHostAndReload,
  openSidebarHostFilter,
  toggleHostFilter,
} from "../support/helpers/hosts";
import { startIsolatedHostDaemon } from "../support/helpers/isolated-host-daemon";
import { getServerId } from "../support/helpers/server-id";
import {
  clickSettingsBackToWorkspace,
  expectHostOnlineWithoutError,
  openSettingsHostSection,
  openSettingsSection,
  selectSettingsHost,
} from "../support/helpers/settings";

function hostConnection(page: Page, serverId: string, repeatForeground = false) {
  return page.evaluate(
    ({ id, repeat }) => {
      if (repeat) document.dispatchEvent(new Event("visibilitychange"));
      const runtime = (
        globalThis as typeof globalThis & {
          __paseoHostRuntimeStore?: {
            getSnapshot(serverId: string): {
              connectionStatus: string;
              clientGeneration: number;
              connectionEpoch: number;
              isCheckingConnection?: boolean;
            } | null;
          };
        }
      ).__paseoHostRuntimeStore;
      const snapshot = runtime?.getSnapshot(id);
      return (
        snapshot && {
          status: snapshot.connectionStatus,
          generation: snapshot.clientGeneration,
          epoch: snapshot.connectionEpoch,
          checking: snapshot.isCheckingConnection ?? false,
        }
      );
    },
    { id: serverId, repeat: repeatForeground },
  );
}

test("workspace and Settings navigation retain the established host connection", async ({
  page,
  withWorkspace,
}) => {
  const workspace = await withWorkspace();
  await workspace.navigateTo();
  const serverId = getServerId();
  const readConnection = () => hostConnection(page, serverId);
  await expect.poll(async () => (await readConnection())?.status).toBe("online");
  const established = await readConnection();

  for (let navigation = 0; navigation < 3; navigation++) {
    await openSettings(page);
    await openSettingsHostSection(page, serverId, "daemon");
    await expectHostOnlineWithoutError(page);
    expect(await readConnection()).toEqual(established);
    expect(await hostConnection(page, serverId, true)).toEqual(established);
    await page.getByTestId("settings-scope-this-device").click();
    await openSettingsSection(page, "appearance");
    expect(await readConnection()).toEqual(established);
    await clickSettingsBackToWorkspace(page);
    expect(await readConnection()).toEqual(established);
  }
});

test("deselecting Main PC and opening its Settings keeps both computer connections", async ({
  page,
  withWorkspace,
}, testInfo) => {
  test.setTimeout(120_000);
  const other = await startIsolatedHostDaemon("settings-continuity-other");
  try {
    const workspace = await withWorkspace();
    await workspace.navigateTo();
    const main = getServerId();
    await addConnectedHostAndReload(page, {
      serverId: other.serverId,
      label: "Other computer",
      port: other.port,
      primaryLabel: "Main PC",
    });
    await expect.poll(async () => (await hostConnection(page, main))?.status).toBe("online");
    await expect
      .poll(async () => (await hostConnection(page, other.serverId))?.status)
      .toBe("online");
    const mainConnection = await hostConnection(page, main);
    const otherConnection = await hostConnection(page, other.serverId);
    await openSidebarHostFilter(page);
    await toggleHostFilter(page, main);
    await toggleHostFilter(page, other.serverId);
    await toggleHostFilter(page, main);
    await page.keyboard.press("Escape");

    await openSettings(page);
    await page.getByTestId("settings-scope-computer").click();
    await selectSettingsHost(page, main);
    await openSettingsHostSection(page, main, "daemon");
    await expectHostOnlineWithoutError(page);
    expect(await hostConnection(page, main, true)).toEqual(mainConnection);
    expect(await hostConnection(page, other.serverId)).toEqual(otherConnection);
    await page.screenshot({ path: testInfo.outputPath("desktop-main-pc-online.png") });

    await selectSettingsHost(page, other.serverId);
    await expectHostOnlineWithoutError(page);
    expect(await hostConnection(page, main, true)).toEqual(mainConnection);
    expect(await hostConnection(page, other.serverId)).toEqual(otherConnection);
    await page.setViewportSize({ width: 390, height: 844 });
    await expectHostOnlineWithoutError(page);
    expect(await hostConnection(page, main, true)).toEqual(mainConnection);
    await page.screenshot({ path: testInfo.outputPath("compact-other-computer-online.png") });
  } finally {
    await other.close();
  }
});
