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

/**
 * Single actions an approved device may be granted beyond its level's targets.
 * A capability is granted at the computer (raising), saved per device, and only
 * ever meaningful together with a level above `standard`. `lock-screen` also
 * needs the computer's own switch, and works only while Windows is locked.
 */
export const DESKTOP_PERMISSION_CAPABILITIES = ["secure-attention", "lock-screen"] as const;
export type DesktopPermissionCapability = (typeof DESKTOP_PERMISSION_CAPABILITIES)[number];

/** Bit for each capability in the READY frame's second byte, in table order. */
export const desktopCapabilityBit = (capability: DesktopPermissionCapability): number =>
  1 << DESKTOP_PERMISSION_CAPABILITIES.indexOf(capability);

/** The capabilities a level can carry: none at `standard`, whatever was granted above it. */
export function effectiveCapabilities(
  level: DesktopPermissionLevel,
  granted: readonly DesktopPermissionCapability[],
): readonly DesktopPermissionCapability[] {
  if (level === "standard") return [];
  return DESKTOP_PERMISSION_CAPABILITIES.filter((capability) => granted.includes(capability));
}

export function elevatedCapabilityAllowed(
  level: DesktopPermissionLevel,
  granted: readonly DesktopPermissionCapability[],
  capability: DesktopPermissionCapability,
): boolean {
  return effectiveCapabilities(level, granted).includes(capability);
}

/** Adding a capability is raising; dropping one is lowering and needs no approval. */
export function capabilityChange(
  had: boolean,
  wants: boolean,
): "none" | "lower" | "approve-at-computer" {
  if (had === wants) return "none";
  return wants ? "approve-at-computer" : "lower";
}
