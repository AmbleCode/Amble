import { shell, systemPreferences } from "electron";
import { SETTINGS_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";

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

export function mapScreenRecordingStatus(value: string): ReadinessStatus {
  if (value === "granted") return { state: "granted", code: null };
  if (value === "denied" || value === "restricted") {
    return { state: "denied", code: SETTINGS_DIAGNOSTIC_CODES.MAC_SCREEN_RECORDING_DENIED };
  }
  return {
    state: "not-checked",
    code: SETTINGS_DIAGNOSTIC_CODES.MAC_SCREEN_RECORDING_NOT_DETERMINED,
  };
}

export function mapAccessibilityStatus(trusted: boolean): ReadinessStatus {
  return trusted
    ? { state: "granted", code: null }
    : { state: "denied", code: SETTINGS_DIAGNOSTIC_CODES.MAC_ACCESSIBILITY_DENIED };
}

export function readMacDesktopPermissions(input: {
  platform: string;
  getScreenRecordingStatus: () => string;
  isAccessibilityTrusted: () => boolean;
}): MacDesktopPermissionStatus | null {
  if (input.platform !== "darwin") return null;
  let screenRecording: ReadinessStatus;
  let accessibility: ReadinessStatus;
  try {
    screenRecording = mapScreenRecordingStatus(input.getScreenRecordingStatus());
  } catch {
    screenRecording = {
      state: "not-checked",
      code: SETTINGS_DIAGNOSTIC_CODES.MAC_SCREEN_RECORDING_CHECK_FAILED,
    };
  }
  try {
    accessibility = mapAccessibilityStatus(input.isAccessibilityTrusted());
  } catch {
    accessibility = {
      state: "not-checked",
      code: SETTINGS_DIAGNOSTIC_CODES.MAC_ACCESSIBILITY_CHECK_FAILED,
    };
  }
  return {
    screenRecording,
    accessibility,
    // Quartz events are posted by a separate executable with its own TCC identity.
    // Electron's AX check cannot establish the helper's trust. Never claim it has.
    inputHelper: {
      state: "not-checked",
      code: SETTINGS_DIAGNOSTIC_CODES.MAC_INPUT_HELPER_TRUST_NOT_CHECKED,
    },
  };
}

export function getMacDesktopPermissions(): MacDesktopPermissionStatus | null {
  return readMacDesktopPermissions({
    platform: process.platform,
    getScreenRecordingStatus: () => systemPreferences.getMediaAccessStatus("screen"),
    isAccessibilityTrusted: () => systemPreferences.isTrustedAccessibilityClient(false),
  });
}

const PANES = {
  screenRecording: "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture",
  accessibility: "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility",
} as const;

export async function openMacPermissionPane(input: Record<string, unknown> | undefined) {
  if (process.platform !== "darwin") throw new Error("MAC_PERMISSION_PANE_UNAVAILABLE");
  const kind = input?.kind;
  if (kind !== "screenRecording" && kind !== "accessibility") {
    throw new Error("MAC_PERMISSION_PANE_INVALID");
  }
  try {
    await shell.openExternal(PANES[kind]);
  } catch {
    throw new Error("MAC_PERMISSION_PANE_OPEN_FAILED");
  }
}
