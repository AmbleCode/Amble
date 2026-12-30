import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { SidebarCalloutProvider } from "@/contexts/sidebar-callout-context";
import { SidebarCalloutSlot } from "@/components/sidebar-callout-slot";
import { UpdateCalloutSource } from "./update-callout-source";

const updater = vi.hoisted(() => ({
  state: {
    isDesktopApp: true,
    updateMode: "automatic" as "automatic" | "notify" | "off",
    isLoadingSettings: false,
    status: "available" as "available" | "pending" | "installing" | "error",
    availableUpdate: { latestVersion: "0.2.3", readyToInstall: false } as {
      latestVersion: string;
      readyToInstall: boolean;
    } | null,
    downloadProgress: null as { percent: number } | null,
    errorMessage: null as string | null,
    checkForUpdates: vi.fn().mockResolvedValue(null),
    installUpdate: vi.fn().mockResolvedValue(null),
    isInstalling: false,
    isWaitingForAgents: false,
    cancelWaitingInstall: vi.fn(),
  },
}));

vi.mock("@/changelog", () => ({ openChangelog: vi.fn() }));
vi.mock("@/desktop/updates/use-desktop-app-updater", () => ({
  useDesktopAppUpdater: () => updater.state,
  setDesktopUpdateAgentHold: vi.fn(),
}));
// The hold reads the local host; these tests drive the updater state directly.
vi.mock("@/features/host-presence/update-when-idle/hold", () => ({
  useLocalUpdateHold: () => ({ hold: false, setting: null }),
  useWaitingInstall: () => {},
}));

const container = document.createElement("div");
container.style.display = "flex";
container.style.flexDirection = "column";
container.style.width = "320px";
container.style.height = "640px";
container.style.background = "#f4f4f5";
container.style.color = "#111";
document.body.appendChild(container);
const spacer = document.createElement("div");
spacer.style.flex = "1";
container.appendChild(spacer);
const calloutHost = document.createElement("div");
container.appendChild(calloutHost);
const root = createRoot(calloutHost);

afterEach(() => {
  flushSync(() => root.render(null));
  updater.state.updateMode = "automatic";
  updater.state.status = "available";
  updater.state.availableUpdate = { latestVersion: "0.2.3", readyToInstall: false };
  updater.state.downloadProgress = null;
  updater.state.errorMessage = null;
  updater.state.isInstalling = false;
  updater.state.isWaitingForAgents = false;
  updater.state.cancelWaitingInstall.mockClear();
  updater.state.checkForUpdates.mockClear();
  updater.state.installUpdate.mockClear();
});

afterAll(() => root.unmount());

function renderCallout() {
  flushSync(() =>
    root.render(
      <SidebarCalloutProvider>
        <UpdateCalloutSource />
        <SidebarCalloutSlot />
      </SidebarCalloutProvider>,
    ),
  );
}

test("available update uses the callout wording and actions", async () => {
  await page.viewport(390, 700);
  await i18n.changeLanguage("en");
  renderCallout();

  await expect.element(page.getByText("Update available", { exact: true })).toBeVisible();
  await expect
    .element(page.getByText("v0.2.3 is available to download.", { exact: true }))
    .toBeVisible();
  await expect
    .element(
      page.getByText("Upgrading the app will stop running agents and close terminal sessions."),
    )
    .toBeVisible();
  await expect.element(page.getByRole("button", { name: "What's new" })).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Download", exact: true })).toBeEnabled();
  expect(updater.state.installUpdate).not.toHaveBeenCalled();
  await page.screenshot({ path: "./.vitest-screenshots/update-callout-available.png" });
});

test("downloading update shows the progress bar and disables the action", async () => {
  await page.viewport(390, 700);
  await i18n.changeLanguage("en");
  updater.state.status = "installing";
  updater.state.isInstalling = true;
  updater.state.downloadProgress = { percent: 42 };
  renderCallout();

  await expect.element(page.getByText("Downloading update", { exact: true })).toBeVisible();
  await expect.element(page.getByText("Downloading v0.2.3... 42%", { exact: true })).toBeVisible();
  await expect.element(page.getByRole("progressbar")).toBeVisible();
  await expect.element(page.getByRole("button", { name: "Downloading..." })).toBeDisabled();
  await page.screenshot({ path: "./.vitest-screenshots/update-callout-downloading.png" });
});

test("downloaded update says it is ready to install in notify mode", async () => {
  await page.viewport(390, 700);
  await i18n.changeLanguage("en");
  updater.state.updateMode = "notify";
  updater.state.availableUpdate = { latestVersion: "0.2.3", readyToInstall: true };
  renderCallout();

  await expect
    .element(page.getByText("v0.2.3 is ready to install.", { exact: true }))
    .toBeVisible();
  await expect.element(page.getByRole("button", { name: "Install & restart" })).toBeEnabled();
  expect(updater.state.installUpdate).not.toHaveBeenCalled();
  await page.screenshot({ path: "./.vitest-screenshots/update-callout-ready.png" });
});

test("automatic mode installs a downloaded update without a click", async () => {
  await page.viewport(390, 700);
  await i18n.changeLanguage("en");
  updater.state.updateMode = "automatic";
  updater.state.availableUpdate = { latestVersion: "0.2.3", readyToInstall: true };
  renderCallout();

  await vi.waitFor(() => {
    expect(updater.state.installUpdate).toHaveBeenCalledTimes(1);
  });
  await expect.element(page.getByText("Update available", { exact: true })).toBeVisible();
});

test("failed update keeps the error visible and offers retry", async () => {
  await page.viewport(390, 700);
  await i18n.changeLanguage("en");
  updater.state.status = "error";
  updater.state.availableUpdate = null;
  updater.state.errorMessage = "The download could not be verified.";
  renderCallout();

  await expect.element(page.getByText("Update failed", { exact: true })).toBeVisible();
  await expect
    .element(page.getByText("The download could not be verified.", { exact: true }))
    .toBeVisible();
  await expect.element(page.getByRole("button", { name: "Retry" })).toBeEnabled();
  await page.screenshot({ path: "./.vitest-screenshots/update-callout-error.png" });
});

test("an update waiting for agents can be cancelled or installed anyway", async () => {
  await page.viewport(390, 700);
  await i18n.changeLanguage("en");
  updater.state.updateMode = "notify";
  updater.state.isWaitingForAgents = true;
  renderCallout();

  await expect.element(page.getByText("Update waiting", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  expect(updater.state.cancelWaitingInstall).toHaveBeenCalled();
  await page.getByRole("button", { name: "Update now", exact: true }).click();
  expect(updater.state.installUpdate).toHaveBeenCalledWith({ now: true });
});
