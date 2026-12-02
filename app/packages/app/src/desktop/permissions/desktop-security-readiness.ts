import { getDesktopHost } from "@/desktop/host";
import {
  getDesktopSandboxDiagnostics,
  type DesktopSandboxDiagnostics,
} from "@/desktop/daemon/desktop-daemon";
import { invokeDesktopCommand } from "@/desktop/electron/invoke";

export type ReadinessState = "granted" | "denied" | "not-checked";
export interface ReadinessStatus {
  state: ReadinessState;
  code: string | null;
}
export interface MacDesktopPermissionStatus {
  screenRecording: ReadinessStatus;
  accessibility: ReadinessStatus;
  inputHelper: ReadinessStatus;
}

export const LINUX_SANDBOX_HELP_URL = "https://www.amblecode.com/docs/linux-sandbox.html";

export function desktopSecurityPlatform(): "linux" | "darwin" | null {
  const platform = getDesktopHost()?.platform;
  return platform === "linux" || platform === "darwin" ? platform : null;
}

export async function readLinuxSandboxStatus(): Promise<DesktopSandboxDiagnostics> {
  return getDesktopSandboxDiagnostics();
}

function isReadinessStatus(raw: unknown): raw is ReadinessStatus {
  if (typeof raw !== "object" || raw === null) return false;
  const value = raw as Record<string, unknown>;
  return (
    (value.state === "granted" || value.state === "denied" || value.state === "not-checked") &&
    (value.code === null || typeof value.code === "string")
  );
}

export async function readMacDesktopPermissionStatus(): Promise<MacDesktopPermissionStatus> {
  const raw: unknown = await invokeDesktopCommand("desktop_mac_permissions");
  if (typeof raw !== "object" || raw === null) throw new Error("MAC_PERMISSION_STATUS_INVALID");
  const value = raw as Record<string, unknown>;
  if (
    !isReadinessStatus(value.screenRecording) ||
    !isReadinessStatus(value.accessibility) ||
    !isReadinessStatus(value.inputHelper)
  ) {
    throw new Error("MAC_PERMISSION_STATUS_INVALID");
  }
  return {
    screenRecording: value.screenRecording,
    accessibility: value.accessibility,
    inputHelper: value.inputHelper,
  };
}

export async function openMacPermissionSettings(kind: "screenRecording" | "accessibility") {
  await invokeDesktopCommand("desktop_open_mac_permission_pane", { kind });
}
