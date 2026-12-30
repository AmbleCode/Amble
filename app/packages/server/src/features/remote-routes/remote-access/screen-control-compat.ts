import { CLIENT_CAPS } from "@getpaseo/protocol/client-capabilities";
import { withLegacyDesktopControl } from "@getpaseo/protocol/desktop-control-compat";

/**
 * COMPAT(desktopControl): apps up to Amble v0.2.7 do not know `desktop.control`, so every list they
 * save leaves it out, and to them `desktop.use` means viewing and controlling a screen. Reads their
 * list that way, except for a device that can view and not control: only a newer app can have
 * chosen that, so it stays. Remove once the supported floor is v0.2.8.
 */
export function readOlderAppPermissions(
  requested: readonly string[],
  held: readonly string[],
): string[] {
  if (held.includes("desktop.use") && !held.includes("desktop.control")) return [...requested];
  return withLegacyDesktopControl({ permissions: [...requested] }).permissions;
}

/**
 * Whether this device is connected and none of its connections knows the screen control
 * permission. A device with no connection to judge by counts as current, so its list is taken
 * exactly as sent.
 */
export function isOlderScreenControlApp(
  connections: Iterable<{
    principalId: string;
    sockets: { size: number };
    session: { supports(capability: string): boolean };
  }>,
  principalId: string,
): boolean {
  let connected = false;
  for (const connection of connections) {
    if (connection.principalId !== principalId || connection.sockets.size === 0) continue;
    if (connection.session.supports(CLIENT_CAPS.desktopControl)) return false;
    connected = true;
  }
  return connected;
}
