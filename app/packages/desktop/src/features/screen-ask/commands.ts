import type { DesktopCommandHandler } from "../../settings/desktop-settings-commands.js";
import type { ScreenAskSettings } from "./settings.js";

export interface ScreenAskStatus {
  supported: boolean;
  /** The shortcut is registered with the system right now. */
  registered: boolean;
}

export interface ScreenAskControl {
  apply(settings: ScreenAskSettings): void;
  status(): ScreenAskStatus;
}

let control: ScreenAskControl | null = null;

export function setScreenAskControl(next: ScreenAskControl | null): void {
  control = next;
}

/** Re-registers the shortcut whenever the app window saves settings. */
export function createScreenAskCommandHandlers(
  base: Record<string, DesktopCommandHandler>,
): Record<string, DesktopCommandHandler> {
  const patch = base.patch_desktop_settings;
  return {
    patch_desktop_settings: async (args, context) => {
      const result = (await patch?.(args, context)) as { screenAsk?: ScreenAskSettings };
      if (result?.screenAsk) control?.apply(result.screenAsk);
      return result;
    },
    screen_ask_status: () => control?.status() ?? { supported: false, registered: false },
  };
}
