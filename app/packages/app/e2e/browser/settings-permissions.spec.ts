import { expect, test } from "../support/fixtures";
import { gotoAppShell } from "../support/helpers/app";
import { getServerId } from "../support/helpers/server-id";
import { expectSettingsHeader, goBackInSettings } from "../support/helpers/settings";
import { buildClientHostSettingsRoute, buildSettingsHostSectionRoute } from "@/utils/host-routes";

test.use({
  e2eDaemonConfig: {
    version: 1,
    daemon: { ownerLan: { enabled: false }, previewLan: { enabled: false } },
  },
});

for (const width of [1280, 390]) {
  test(`computer Permissions and Paired Devices have separate destinations at ${width}px`, async ({
    page,
  }, testInfo) => {
    // Eleven full navigations, each of which waits for the host socket to reconnect.
    test.setTimeout(180_000);
    await page.setViewportSize({ width, height: 900 });
    await gotoAppShell(page);
    await page.evaluate(
      (theme) => {
        const saved = JSON.parse(localStorage.getItem("@paseo:app-settings") ?? "{}");
        localStorage.setItem(
          "@paseo:app-settings",
          JSON.stringify({ ...saved, theme, experienceMode: "developer" }),
        );
      },
      width > 600 ? "dark" : "light",
    );
    const serverId = getServerId();
    await page.goto(buildClientHostSettingsRoute(serverId));
    // This device's page for the computer: how to reach it, how it looks, and removing it.
    const connections = page.getByTestId("host-page-connections-card");
    const appearance = page.getByTestId("host-appearance-section");
    const dangerZone = page.getByTestId("host-page-remove-host-card");
    await expect(dangerZone).toBeVisible();
    const connectionBounds = await connections.boundingBox();
    const appearanceBounds = await appearance.boundingBox();
    expect(connectionBounds).not.toBeNull();
    expect(appearanceBounds).not.toBeNull();
    expect(
      appearanceBounds!.y - (connectionBounds!.y + connectionBounds!.height),
    ).toBeGreaterThanOrEqual(24);
    const dangerBounds = await dangerZone.boundingBox();
    expect(dangerBounds).not.toBeNull();
    expect(
      dangerBounds!.y - (appearanceBounds!.y + appearanceBounds!.height),
    ).toBeGreaterThanOrEqual(24);
    await page.screenshot({
      path: testInfo.outputPath(`overview-${width}.png`),
      fullPage: true,
    });
    await page.goto(buildSettingsHostSectionRoute(serverId, "daemon"));
    await expect(page.getByTestId("host-page-identity")).toBeVisible();
    await expect(page.getByTestId("host-options-settings")).toHaveCount(0);
    const permissions = buildSettingsHostSectionRoute(serverId, "permissions");
    await page.goto(permissions);
    await expect(page.getByTestId("host-permissions-open")).toHaveCount(0);
    await expect(page.getByTestId("autoContextHandoff-switch")).toHaveCount(0);
    // The computer's switches and the sharing permissions are both on the Permissions tab.
    await expect(page.getByTestId("host-options-settings")).toBeVisible();
    for (const capability of [
      "desktop",
      "desktopControl",
      "shareApp",
      "publish",
    ]) {
      await expect(page.getByTestId(`host-remote-access-enabled-${capability}`)).toHaveCount(0);
    }
    await expect(page.getByTestId("remote-app-access")).toHaveCount(0);
    await expect(page.getByTestId("pair-device-add")).toHaveCount(0);

    for (const capability of ["models", "orchestration", "files"]) {
      await expect(page.getByTestId(`host-remote-access-enabled-${capability}`)).toBeVisible();
    }
    for (const capability of ["desktop", "desktopControl", "shareApp", "publish"]) {
      await expect(page.getByTestId(`host-remote-access-enabled-${capability}`)).toHaveCount(0);
    }

    const models = page.getByTestId("host-remote-access-enabled-models");
    const initial = await models.getAttribute("aria-checked");
    await models.click();
    await expect(models).toHaveAttribute("aria-checked", initial === "true" ? "false" : "true");
    await page.reload();
    await expect(models).toHaveAttribute("aria-checked", initial === "true" ? "false" : "true");
    await models.click();
    await expect(models).toHaveAttribute("aria-checked", initial ?? "false");

    await page.goto(permissions);
    for (const removed of [
      "Models and cross-computer agents",
      "Agent tools and approvals",
      "Model connections and consent",
    ]) {
      await expect(page.getByRole("button", { name: removed, exact: true })).toHaveCount(0);
    }
    // Models across computers is under AI & agents, Orchestration, Remote agent.
    await page.goto(buildSettingsHostSectionRoute(serverId, "ai"));
    if (width > 600) {
      await page.getByTestId("ai-agents-tab-orchestration").click();
    } else {
      await page.getByTestId("ai-agents-page-chooser").click();
      await page.getByTestId("ai-agents-chooser-orchestration").click();
    }
    await page.getByTestId("orchestration-nav-remote-agent").click();
    await expect(page.getByTestId("remote-models-section")).toBeVisible();
    await expect(page.getByTestId("host-permissions-open")).toBeVisible();
    await page.getByTestId("host-permissions-open").click();
    // The page the link was pressed on stays mounted, hidden, underneath the one it opens.
    if (width > 600) {
      await expect(page.getByTestId("page-title").filter({ visible: true })).toHaveText(
        "Permissions",
      );
    }
    await expect(
      page.getByTestId("host-remote-access-enabled-models").filter({ visible: true }),
    ).toBeVisible();

    await page.goto(buildSettingsHostSectionRoute(serverId, "devices"));
    await expect(page.getByTestId("pair-device-paired-list")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId("host-remote-access-enabled-models")).toHaveCount(0);
    if (width > 600) {
      await expectSettingsHeader(page, "Devices");
      await expect(
        page
          .getByTestId("settings-sidebar")
          .getByRole("button", { name: "Permissions", exact: true }),
      ).toBeVisible();
      await expect(
        page.getByTestId("settings-sidebar").getByRole("button", { name: "Devices", exact: true }),
      ).toBeVisible();
    }
    await expect(page.getByTestId("remote-paired-device-access")).toBeVisible();
    await expect(page.getByRole("button", { name: "Refresh devices", exact: true })).toBeVisible();
    await expect(page.getByTestId("pair-device-paired-list")).toContainText("This device");
    await expect(page.getByTestId("devices-connected-clients-card")).toHaveCount(0);
    await expect(page.getByTestId("connection-settings-panel")).toBeVisible();
    await expect(
      page.getByRole("switch", { name: "Enable nearby full host access" }),
    ).toBeEnabled();
    // Viewers never control a computer's screens (ADR-0031), so no grant control is offered.
    await expect(page.getByTestId("viewer-desktop-grants")).toHaveCount(0);
    await expect(page.getByRole("switch", { name: /desktop access/i })).toHaveCount(0);
    await expect(page.getByTestId("host-remote-access-enabled-models")).toHaveCount(0);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);
    await page.screenshot({
      path: testInfo.outputPath(`paired-devices-${width}.png`),
      fullPage: true,
    });

    await page.getByTestId("devices-pair-button").click();
    await page.getByTestId("pair-device-add").click();
    await expect(page.getByTestId("pair-device-type-owner")).toBeVisible();
    await expect(page.getByTestId("pair-device-type-viewer")).toBeVisible();
    await page.getByTestId("pair-device-type-owner").click();
    const ownerName = page.getByRole("textbox", { name: "Full Access device name" });
    await expect(ownerName).toBeVisible();
    await ownerName.fill("Browser Owner invitation");
    await page.getByTestId("pair-device-owner-create").click();
    await expect(
      page
        .getByRole("alert")
        .filter({ hasText: "This connection can't create Full Access invitations" }),
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Copy pairing link" })).toHaveCount(0);
    await page.screenshot({
      path: testInfo.outputPath(`owner-sign-in-required-${width}.png`),
      fullPage: true,
    });
    await page.getByRole("button", { name: "Close", exact: true }).click();
    await expect(ownerName).toBeHidden();

    // This worker owns its isolated host; no live host or relay setting is changed.
    const nearby = page.getByRole("switch", { name: "Enable nearby full host access" });
    await expect(nearby).toBeEnabled();
    await expect(nearby).toHaveAttribute("aria-checked", "false");
    await nearby.click();
    await page.getByRole("button", { name: "Advanced connection settings", exact: true }).click();
    await page
      .getByRole("radiogroup", { name: "Host access network" })
      .getByRole("radio")
      .first()
      .click();
    await page.getByRole("button", { name: "Save LAN settings", exact: true }).click();
    await expect(page.getByText("Network settings saved.", { exact: true })).toBeVisible();
    await page.reload();
    await expect(nearby).toHaveAttribute("aria-checked", "true");
    await nearby.click();
    await page.getByRole("button", { name: "Save LAN settings", exact: true }).click();
    await expect(page.getByText("Network settings saved.", { exact: true })).toBeVisible();

    if (width > 600) {
      await page.getByTestId("settings-host-section-permissions").click();
    } else {
      await goBackInSettings(page);
      if (!(await page.getByTestId("settings-host-section-permissions").isVisible())) {
        await page.getByTestId("settings-scope-computer").click();
      }
      await page.getByTestId("settings-host-section-permissions").click();
    }
    await expect(page.getByTestId("host-remote-access-enabled-models")).toBeVisible();
    await expect(page.getByTestId("remote-app-access")).toHaveCount(0);
    if (width < 600) {
      await goBackInSettings(page);
      if (!(await page.getByTestId("settings-host-section-devices").isVisible())) {
        await page.getByTestId("settings-scope-computer").click();
      }
    }
    await page.getByTestId("settings-host-section-devices").click();
    await expect(page.getByTestId("pair-device-paired-list")).toBeVisible();
    await expect(page.getByRole("button", { name: "Refresh devices", exact: true })).toBeVisible();
  });
}
