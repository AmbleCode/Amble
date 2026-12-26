// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { expect, test as base } from "../support/fixtures";
import { platform } from "node:os";
import { gotoAppShell } from "../support/helpers/app";
import {
  addConnectedHostAndReload,
  chooseHostBadgeDisplay,
  chooseHostColor,
  chooseHostIcon,
  expectHostAppearancePreview,
  expectHostBadgeIconOnly,
  expectHostBadgeName,
  expectHostBadgeTinted,
  expectHostSelectorStatusIcon,
  expectHostsSettingsOpen,
  expectNoHostBadge,
  leaveHostAppearanceSettings,
  manageHostsButton,
  openHostAppearanceSettings,
  reloadPreservingHostRegistry,
  renameHostFromSettings,
  waitForConnectedHost,
} from "../support/helpers/hosts";
import { clickSettingsBackToWorkspace } from "../support/helpers/settings";
import {
  type IsolatedHostDaemon,
  startIsolatedHostDaemon,
} from "../support/helpers/isolated-host-daemon";
import { seedWorkspace, type SeededWorkspace } from "../support/helpers/seed-client";
import { getServerId } from "../support/helpers/server-id";
import { waitForSidebarHydration } from "../support/helpers/workspace-ui";
import { HOST_ICON_ICO_FIXTURE } from "../../src/hosts/uploaded-icon.fixture";

const PRIMARY_HOST_LABEL = "Primary Host";
const SECONDARY_HOST_LABEL = "Secondary Host";

function loadedIconWidth(node: HTMLElement | SVGElement): number {
  return (node as HTMLImageElement).naturalWidth;
}

interface TwoHostSidebar {
  primaryServerId: string;
  primaryWorkspaceId: string;
  secondaryServerId: string;
  secondaryWorkspaceId: string;
}

// Every workspace names the host it runs on, so one host is enough for a badge. Two
// real daemons keep the "hide one host without hiding the other" step meaningful.
const test = base.extend<{ twoHostSidebar: TwoHostSidebar }>({
  twoHostSidebar: async ({ page }, provide) => {
    const secondaryHost: IsolatedHostDaemon = await startIsolatedHostDaemon(
      "host-appearance-secondary",
    );
    let primary: SeededWorkspace | null = null;
    let secondary: SeededWorkspace | null = null;

    try {
      primary = await seedWorkspace({
        repoPrefix: "host-appearance-primary-",
        title: "Primary workspace",
      });
      secondary = await seedWorkspace({
        repoPrefix: "host-appearance-secondary-",
        title: "Secondary workspace",
        port: secondaryHost.port,
      });

      await gotoAppShell(page);
      await addConnectedHostAndReload(page, {
        serverId: secondaryHost.serverId,
        label: SECONDARY_HOST_LABEL,
        port: secondaryHost.port,
        primaryLabel: PRIMARY_HOST_LABEL,
      });
      await waitForSidebarHydration(page);
      await waitForConnectedHost(page, {
        serverId: secondaryHost.serverId,
        endpoint: `localhost:${secondaryHost.port}`,
      });

      await provide({
        primaryServerId: getServerId(),
        primaryWorkspaceId: primary.workspaceId,
        secondaryServerId: secondaryHost.serverId,
        secondaryWorkspaceId: secondary.workspaceId,
      });
    } finally {
      await primary?.cleanup().catch(() => undefined);
      await secondary?.cleanup().catch(() => undefined);
      await secondaryHost.close().catch(() => undefined);
    }
  },
});

test.describe.configure({ timeout: 180_000 });

test("customizes a host badge and preserves its appearance after reload", async ({
  page,
  twoHostSidebar,
}) => {
  const badge = {
    serverId: twoHostSidebar.secondaryServerId,
    workspaceId: twoHostSidebar.secondaryWorkspaceId,
  };
  const hostName = "Developer MacBook Pro";
  const osMarks: Partial<Record<NodeJS.Platform, string>> = { win32: "Windows", darwin: "macOS" };
  const osMark = osMarks[platform()] ?? "Linux";

  await test.step("rename the host and use its available sidebar width", async () => {
    await expectHostBadgeName(page, { ...badge, hostName: SECONDARY_HOST_LABEL });
    await openHostAppearanceSettings(page, badge.serverId);
    await renameHostFromSettings(page, hostName);
    await leaveHostAppearanceSettings(page);
    await expectHostBadgeName(page, { ...badge, hostName });

    const row = page.getByTestId(`sidebar-workspace-row-${badge.serverId}:${badge.workspaceId}`);
    const hostBadge = row.getByTestId(`host-badge-${badge.serverId}`);
    const [badgeBox, rowBox] = await Promise.all([hostBadge.boundingBox(), row.boundingBox()]);
    expect(badgeBox).not.toBeNull();
    expect(rowBox).not.toBeNull();
    expect(badgeBox!.width).toBeGreaterThan(96);
    expect(badgeBox!.x + badgeBox!.width).toBeLessThanOrEqual(rowBox!.x + rowBox!.width);
    const widths = await hostBadge.getByText(hostName, { exact: true }).evaluate((label) => ({
      client: label.clientWidth,
      content: label.scrollWidth,
    }));
    expect(widths.content).toBeLessThanOrEqual(widths.client);
  });

  await test.step("preview a color and icon and apply them to the sidebar badge, host selectors, and host popover", async () => {
    await openHostAppearanceSettings(page, badge.serverId);
    await chooseHostColor(page, "Teal");
    await chooseHostIcon(page, "Laptop");
    await expectHostAppearancePreview(page, { serverId: badge.serverId, hostName, color: "teal" });
    await test.info().attach("OS appearance preview", {
      body: await page.screenshot(),
      contentType: "image/png",
    });

    // The Settings sidebar host selector shows the host's resolved icon badged with its status dot.
    const settingsHostPicker = page.getByTestId("settings-host-picker");
    await settingsHostPicker.click();
    await page.getByTestId(`settings-host-picker-item-${badge.serverId}`).click();
    await expectHostSelectorStatusIcon(settingsHostPicker, { color: "teal" });

    await leaveHostAppearanceSettings(page);
    await expectHostBadgeTinted(page, { ...badge, hostName, color: "teal" });

    // The New Workspace host selector also shows the host icon with its status dot.
    await page.getByTestId("sidebar-global-new-workspace").click();
    const newWorkspaceHostTrigger = page.getByTestId("host-picker-trigger");
    await expect(newWorkspaceHostTrigger).toBeVisible();
    await newWorkspaceHostTrigger.click();
    await page.getByTestId(`new-workspace-host-picker-option-${badge.serverId}`).click();
    await expectHostSelectorStatusIcon(newWorkspaceHostTrigger, { color: "teal" });

    await page.getByTestId("sidebar-hosts-trigger").click();
    const hostRow = page.getByTestId(`sidebar-host-row-${badge.serverId}`);
    await expect(hostRow).toBeVisible();
    await expect(hostRow).toContainText(/Connected · localhost:\d+/);
    await expect(hostRow).toContainText(/\d+(?:\.\d+)?(?:µs|ms|s)/);
    await expect(hostRow).not.toContainText(/agents?/i);
    await page.keyboard.press("Escape");
  });

  await test.step("keep the icon-only preference through reload", async () => {
    await openHostAppearanceSettings(page, badge.serverId);
    await chooseHostBadgeDisplay(page, "Icon only");
    await leaveHostAppearanceSettings(page);
    await expectHostBadgeIconOnly(page, { ...badge, hostName });
    await reloadPreservingHostRegistry(page);
    await waitForSidebarHydration(page);
    await expectHostBadgeIconOnly(page, { ...badge, hostName });
  });

  await test.step("choose an OS mark and keep the preview, sidebar and saved choice aligned", async () => {
    await openHostAppearanceSettings(page, badge.serverId);
    const preview = page.getByTestId("host-appearance-preview").locator("svg");
    const laptopIcon = await preview.innerHTML();
    await chooseHostIcon(page, osMark);
    const osIcon = await preview.innerHTML();
    expect(osIcon).not.toBe(laptopIcon);
    await leaveHostAppearanceSettings(page);
    const sidebarIcon = page
      .getByTestId(`sidebar-workspace-row-${badge.serverId}:${badge.workspaceId}`)
      .getByTestId(`host-badge-${badge.serverId}`)
      .locator("svg");
    expect(await sidebarIcon.innerHTML()).toBe(osIcon);
    await reloadPreservingHostRegistry(page);
    await waitForSidebarHydration(page);
    expect(await sidebarIcon.innerHTML()).toBe(osIcon);
    await openHostAppearanceSettings(page, badge.serverId);
    await expect(page.getByRole("button", { name: `Icon, ${osMark}` })).toBeVisible();
    await chooseHostIcon(page, "Laptop");
    expect(await preview.innerHTML()).toBe(laptopIcon);
    await leaveHostAppearanceSettings(page);
    expect(await sidebarIcon.innerHTML()).toBe(laptopIcon);
  });

  await test.step("upload an ICO, retain it after reload and remove it", async () => {
    await openHostAppearanceSettings(page, badge.serverId);
    await page.getByTestId("host-appearance-icon").click();
    const chooserReady = page.waitForEvent("filechooser");
    await page.getByRole("menuitem", { name: /^Upload your own…/ }).click();
    const chooser = await chooserReady;
    await chooser.setFiles({
      name: "computer.ico",
      mimeType: "image/x-icon",
      buffer: Buffer.from(HOST_ICON_ICO_FIXTURE, "base64"),
    });
    await expect(page.getByRole("button", { name: "Icon, Uploaded icon" })).toBeVisible();
    const preview = page.getByTestId("host-appearance-preview").locator("img");
    await expect.poll(() => preview.evaluate(loadedIconWidth)).toBe(32);
    const source = await preview.getAttribute("src");
    await page.screenshot({ path: test.info().outputPath("uploaded-icon-desktop.png") });
    await leaveHostAppearanceSettings(page);
    const sidebar = page
      .getByTestId(`sidebar-workspace-row-${badge.serverId}:${badge.workspaceId}`)
      .getByTestId("host-uploaded-icon");
    await expect(sidebar.locator("img")).toHaveAttribute("src", source!);
    await reloadPreservingHostRegistry(page);
    await waitForSidebarHydration(page);
    await expect(sidebar.locator("img")).toHaveAttribute("src", source!);
    await openHostAppearanceSettings(page, badge.serverId);
    await expect(page.getByRole("button", { name: "Icon, Uploaded icon" })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByTestId("host-appearance-icon").scrollIntoViewIfNeeded();
    await page.screenshot({ path: test.info().outputPath("uploaded-icon-compact.png") });
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.getByTestId("host-appearance-icon").click();
    await page.getByRole("menuitem", { name: "Remove image", exact: true }).click();
    await expect(page.getByRole("button", { name: `Icon, Auto (${osMark})` })).toBeVisible();
    await expect(preview).toHaveCount(0);
    await expect(
      page.getByTestId("host-appearance-preview").locator("svg path").first(),
    ).toBeVisible();
    await leaveHostAppearanceSettings(page);
  });

  await test.step("hide this badge without hiding the other host", async () => {
    await openHostAppearanceSettings(page, badge.serverId);
    await chooseHostBadgeDisplay(page, "Hidden");
    await leaveHostAppearanceSettings(page);
    await expectNoHostBadge(page, { ...badge, hostName });
    await expectHostBadgeName(page, {
      serverId: twoHostSidebar.primaryServerId,
      workspaceId: twoHostSidebar.primaryWorkspaceId,
      hostName: PRIMARY_HOST_LABEL,
    });
  });
});

base(
  "the sidebar host picker adds a host or opens the Hosts settings, by keyboard and click",
  async ({ page }) => {
    await gotoAppShell(page);
    const trigger = page.getByTestId("sidebar-hosts-trigger");
    await expect(trigger).toBeVisible();

    // ArrowDown + Enter on Add host must open the Add connection dialog rather than selecting the active host.
    const addConnectionDialog = page.getByRole("dialog").filter({ hasText: "Add connection" });
    await trigger.click();
    const listbox = page.getByTestId("combobox-desktop-container");
    const addHostOption = page.getByRole("option", { name: "Add host", exact: true });
    await expect(addHostOption).toBeVisible();
    await expect(addHostOption).toHaveAttribute("tabindex", "-1");
    await page.keyboard.press("ArrowDown");
    await expect(listbox).toHaveAttribute(
      "aria-activedescendant",
      (await addHostOption.getAttribute("id"))!,
    );
    await page.keyboard.press("Enter");
    await expect(addConnectionDialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(addConnectionDialog).toBeHidden();

    // Clicking the Add host option also opens Add connection.
    await trigger.click();
    await expect(addHostOption).toBeVisible();
    await addHostOption.click();
    await expect(addConnectionDialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(addConnectionDialog).toBeHidden();

    await base.step("the list keeps focus on open, and Tab moves to the cog and back", async () => {
      await trigger.click();
      await expect(manageHostsButton(page)).toBeVisible();
      await expect(listbox).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(manageHostsButton(page)).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(listbox).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(manageHostsButton(page)).toBeFocused();
    });

    await base.step("Enter on the cog opens Hosts, not the highlighted option", async () => {
      await page.keyboard.press("Enter");
      await expectHostsSettingsOpen(page);
      await expect(addConnectionDialog).toHaveCount(0);
    });

    await base.step("clicking the cog opens Hosts", async () => {
      await clickSettingsBackToWorkspace(page);
      await trigger.click();
      await manageHostsButton(page).click();
      await expectHostsSettingsOpen(page);
      await expect(addConnectionDialog).toHaveCount(0);
    });
  },
);
