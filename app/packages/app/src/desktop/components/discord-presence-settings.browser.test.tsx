import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { afterAll, afterEach, expect, test, vi } from "vitest";
import { page } from "vitest/browser";
import { i18n } from "@/i18n/i18next";
import { DiscordPresenceSettingsSection } from "./discord-presence-settings";

const fixture = vi.hoisted(() => ({
  electron: true,
  available: true,
  enabled: false,
  shareAgentCount: false,
  updateSettings: vi.fn(async () => {}),
}));

vi.mock("@/constants/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/platform")>()),
  getIsElectron: () => fixture.electron,
}));

vi.mock("@/desktop/settings/desktop-settings", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/desktop/settings/desktop-settings")>()),
  useDesktopSettings: () => ({
    settings: {
      discordPresenceAvailable: fixture.available,
      discordPresence: { enabled: fixture.enabled, shareAgentCount: fixture.shareAgentCount },
    },
    isSaving: false,
    updateSettings: fixture.updateSettings,
  }),
}));

const container = document.createElement("div");
container.style.cssText = "width: min(640px, 100%); padding: 24px; box-sizing: border-box;";
document.body.appendChild(container);
const root = createRoot(container);

function render() {
  flushSync(() => root.render(<DiscordPresenceSettingsSection />));
}

afterEach(() => {
  flushSync(() => root.render(null));
  fixture.electron = true;
  fixture.available = true;
  fixture.enabled = false;
  fixture.shareAgentCount = false;
  fixture.updateSettings.mockClear();
});

afterAll(() => root.unmount());

test("hides Discord settings without desktop support or a configured application ID", async () => {
  fixture.electron = false;
  render();
  await expect.element(page.getByTestId("settings-discord-presence")).not.toBeInTheDocument();
  fixture.electron = true;
  fixture.available = false;
  render();
  await expect.element(page.getByTestId("settings-discord-presence")).not.toBeInTheDocument();
});

test("renders two opt-in switches and keeps count sharing separate", async () => {
  await page.viewport(760, 320);
  await i18n.changeLanguage("en");
  render();
  const share = page.getByRole("switch", { name: "Share Amble activity" });
  const count = page.getByRole("switch", { name: "Share running agent count" });
  await expect.element(share).not.toBeChecked();
  await expect.element(count).not.toBeChecked();
  await expect.element(count).toBeDisabled();
  await page.screenshot({
    element: page.getByTestId("settings-discord-presence"),
    path: "./.vitest-screenshots/discord-presence-settings.png",
  });

  await share.click();
  expect(fixture.updateSettings).toHaveBeenCalledWith({ discordPresence: { enabled: true } });
  fixture.enabled = true;
  render();
  await expect.element(share).toBeChecked();
  await expect.element(count).toBeEnabled();
  await count.click();
  expect(fixture.updateSettings).toHaveBeenCalledWith({
    discordPresence: { shareAgentCount: true },
  });
});
