/**
 * What an approved viewing device may reach on a Windows computer beyond
 * Amble's ordinary, unprivileged input. Ordered from the default to the most access.
 */
export const DESKTOP_PERMISSION_LEVELS = [
  "standard",
  "security-prompts",
  "administrator-windows",
  "administrator-approval",
] as const;
export type DesktopPermissionLevel = (typeof DESKTOP_PERMISSION_LEVELS)[number];

export type ElevatedInputTarget =
  | "ordinary-window"
  | "credential-prompt"
  | "administrator-window"
  | "administrator-approval"
  | "lock-screen"
  | "unknown";

/** The lowest level that reaches each target. Targets not listed are never reached. */
const REQUIRED_LEVEL: Partial<Record<ElevatedInputTarget, DesktopPermissionLevel>> = {
  "credential-prompt": "security-prompts",
  "administrator-window": "administrator-windows",
  "administrator-approval": "administrator-approval",
};

const rank = (level: DesktopPermissionLevel) => DESKTOP_PERMISSION_LEVELS.indexOf(level);

export function effectivePermissionLevel(report: unknown): DesktopPermissionLevel {
  return DESKTOP_PERMISSION_LEVELS.find((level) => level === report) ?? "standard";
}

export function permissionLevelChange(
  from: DesktopPermissionLevel,
  to: DesktopPermissionLevel,
): "none" | "lower" | "approve-at-computer" {
  if (rank(to) === rank(from)) return "none";
  return rank(to) < rank(from) ? "lower" : "approve-at-computer";
}

export function elevatedServiceMayInject(
  level: DesktopPermissionLevel,
  target: ElevatedInputTarget,
): boolean {
  const required = REQUIRED_LEVEL[target];
  return required !== undefined && rank(level) >= rank(required);
}
