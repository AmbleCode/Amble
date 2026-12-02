import type { DesktopAppUpdateInstallResult } from "@/desktop/updates/desktop-updates";
import type { DesktopAppUpdateStatus } from "@/desktop/updates/desktop-app-updater";

/** Presentation only; the app-level updater owns automatic checks. */
export type SidebarUpdateButtonMode =
  | "downloading"
  | "ready"
  | "installing"
  | "installed"
  | "error";

export interface SidebarUpdateButtonInput {
  isDesktopApp: boolean;
  status: DesktopAppUpdateStatus;
  isInstalling: boolean;
}

export interface SidebarUpdateButtonState {
  visible: boolean;
  mode: SidebarUpdateButtonMode | null;
  loading: boolean;
  disabled: boolean;
}

const HIDDEN_STATE: SidebarUpdateButtonState = {
  visible: false,
  mode: null,
  loading: false,
  disabled: false,
};

export function resolveSidebarUpdateButtonState(
  input: SidebarUpdateButtonInput,
): SidebarUpdateButtonState {
  if (!input.isDesktopApp) {
    return HIDDEN_STATE;
  }

  if (input.isInstalling || input.status === "installing") {
    return { visible: true, mode: "installing", loading: true, disabled: true };
  }

  switch (input.status) {
    case "pending":
      return { visible: true, mode: "downloading", loading: false, disabled: false };
    case "available":
      return { visible: true, mode: "ready", loading: false, disabled: false };
    case "installed":
      return { visible: true, mode: "installed", loading: false, disabled: true };
    case "error":
      return { visible: true, mode: "error", loading: false, disabled: false };
    case "idle":
    case "checking":
    case "up-to-date":
      return HIDDEN_STATE;
  }
}

export type SidebarUpdateInstallFn = () => Promise<DesktopAppUpdateInstallResult | null>;

/**
 * Runs only from the sheet's "Install & restart" action. This is the single
 * call site that may start the download+install-then-restart path.
 */
export function confirmSidebarUpdateInstall(
  installUpdate: SidebarUpdateInstallFn,
): Promise<DesktopAppUpdateInstallResult | null> {
  return installUpdate();
}
