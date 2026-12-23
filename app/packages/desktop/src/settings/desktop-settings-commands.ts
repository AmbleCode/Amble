// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { DesktopSettingsStore } from "./desktop-settings.js";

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
  return {
    get_desktop_settings: () => settingsStore.get(),
    patch_desktop_settings: (args) => settingsStore.patch(args),
    migrate_legacy_desktop_settings: (args) => settingsStore.migrateLegacyRendererSettings(args),
  };
}
