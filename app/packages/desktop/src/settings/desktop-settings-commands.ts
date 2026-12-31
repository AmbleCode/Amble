// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { DesktopSettings, DesktopSettingsStore } from "./desktop-settings.js";
import { discordPresenceAvailable } from "../features/discord-presence/settings.js";

export interface DesktopCommandContext {
  senderWebContentsId?: number;
  /** The calling page, for commands that answer or authorize that page. */
  sender?: Electron.WebContents;
}

export type DesktopCommandHandler = (
  args?: Record<string, unknown>,
  context?: DesktopCommandContext,
) => unknown;

export function createDesktopSettingsCommandHandlers({
  settingsStore,
}: {
  settingsStore: DesktopSettingsStore;
}): Record<string, DesktopCommandHandler> {
  const expose = async (settings: Promise<DesktopSettings>) => ({
    ...(await settings),
    discordPresenceAvailable,
  });
  return {
    get_desktop_settings: () => expose(settingsStore.get()),
    patch_desktop_settings: (args) => expose(settingsStore.patch(args)),
    migrate_legacy_desktop_settings: (args) =>
      expose(settingsStore.migrateLegacyRendererSettings(args)),
  };
}
