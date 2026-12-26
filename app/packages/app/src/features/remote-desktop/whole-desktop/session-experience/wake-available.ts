import type { WakeGrant } from "@/features/host-presence/host-wake/contract";

/**
 * Whether to show "Wake this computer": wake is built in, this client can send a LAN packet,
 * and the host's cached wake grant (issued while both ends were signed in) is allowed with at
 * least one valid target. It reads the existing grant cache only; it adds no capability.
 */
export function wakeRouteConfigured(input: {
  buildEnabled: boolean;
  canSendFromHere: boolean;
  grant: WakeGrant;
}): boolean {
  return (
    input.buildEnabled &&
    input.canSendFromHere &&
    input.grant.allowed &&
    input.grant.targets.length > 0
  );
}

/** A plain browser cannot send UDP; native apps and the Electron bridge can. */
export function canSendWakeFromHere(input: {
  platform: string;
  hasDesktopBridge: boolean;
}): boolean {
  return input.platform !== "web" || input.hasDesktopBridge;
}
