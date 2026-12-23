import {
  DESKTOP_PERMISSION_LEVELS,
  permissionLevelChange,
  type DesktopPermissionLevel,
} from "@getpaseo/protocol/desktop-permission-levels";

/** A viewing device and the level the elevated input service reports for it. */
export interface ElevatedInputDevice {
  id: string;
  name: string;
  level: DesktopPermissionLevel;
}

export type ElevatedRequestResult =
  | { status: "approve"; code: string }
  | { status: "done" }
  | { status: "failed" };

export interface ElevatedPending {
  deviceId: string;
  level: DesktopPermissionLevel;
  code: string;
}

export interface ElevatedLevelOption {
  level: DesktopPermissionLevel;
  change: ReturnType<typeof permissionLevelChange>;
}

/** The four levels, each marked as lower, higher (needs the computer) or the current one. */
export function elevatedLevelOptions(current: DesktopPermissionLevel): ElevatedLevelOption[] {
  return DESKTOP_PERMISSION_LEVELS.map((level) => ({
    level,
    change: permissionLevelChange(current, level),
  }));
}

/** The 12-character enrollment code, grouped as `XXXX-XXXX-XXXX`. */
export const ELEVATED_CODE_PATTERN =
  /^[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/;

/**
 * What a request changes on screen. A raise only shows the approval step with
 * its code; the saved level stays whatever the service last reported. A code
 * that is not a real enrollment code is never shown.
 */
export function pendingFromResult(
  deviceId: string,
  level: DesktopPermissionLevel,
  result: ElevatedRequestResult,
): ElevatedPending | null {
  if (result.status !== "approve" || !ELEVATED_CODE_PATTERN.test(result.code)) return null;
  return { deviceId, level, code: result.code };
}

/** Pending clears only when the service reports that level, or the device is gone. */
export function reconcilePending(
  pending: ElevatedPending | null,
  devices: readonly ElevatedInputDevice[],
): ElevatedPending | null {
  if (!pending) return null;
  const device = devices.find((candidate) => candidate.id === pending.deviceId);
  return device && device.level !== pending.level ? pending : null;
}
