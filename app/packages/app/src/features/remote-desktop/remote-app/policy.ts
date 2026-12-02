import { Platform } from "react-native";
import type { ActiveConnection } from "@/runtime/host-runtime";
import { isLocalNetworkEndpoint } from "@/types/host-connection";

/**
 * Specific-app streaming store policy. Generic whole-desktop mirrors have
 * their own entry and host authorization and may use LAN or relay connections.
 *
 * Apple App Review 4.2.7(a) requires a remote-desktop client that mirrors
 * specific software to connect only over a local, LAN-based network, and 2.5.14
 * requires explicit consent plus a visible indicator while a screen is being
 * captured. The iOS client therefore refuses a remote-app session unless the
 * host is reached on the LAN, and every remote-app session opens only after an
 * acknowledged consent prompt with a live indicator shown while it runs.
 * Android, web and Electron keep the full transport set (direct, LAN, relay,
 * STUN/TURN).
 *
 * See docs/releases/play-policy/store-terms-pass-2026-09-17.md (A2, A13).
 */

/** The App Store rule is iOS (and iPadOS, which reports `ios`). */
export function isAppleRemoteDesktopPlatform(os: string): boolean {
  return os === "ios";
}

export const REMOTE_APP_LAN_ONLY_ON_APPLE = isAppleRemoteDesktopPlatform(Platform.OS);
// Owner-enabled on iPhone/iPad as well as the existing clients. Availability is
// separate from the Apple LAN predicate, consent and source-specific host grants.
// See docs/implementation/iphone-feature-availability-20261005.md.
export const isSpecificAppStreamAvailable = (_os: string) => true;
export const REMOTE_APP_IOS_V1_DISABLED = !isSpecificAppStreamAvailable(Platform.OS);
export const REMOTE_APP_IOS_V1_MESSAGE =
  "Individual app streaming is unavailable on iPhone and iPad in this release. Whole desktop supports local and relay connections.";

type ConnectionLike = Pick<ActiveConnection, "type"> & { endpoint?: string };

/**
 * Whether the active transport keeps the client on the host's local network.
 * Loopback, private-range and `.local` direct TCP, local sockets and local pipes
 * are LAN; relay, remote SSH and off-network direct TCP are not. Missing or
 * unparseable input fails closed.
 */
export function isLanActiveConnection(connection: ConnectionLike | null | undefined): boolean {
  if (!connection) return false;
  if (connection.type === "directSocket" || connection.type === "directPipe") return true;
  if (connection.type === "directTcp") {
    return typeof connection.endpoint === "string" && isLocalNetworkEndpoint(connection.endpoint);
  }
  return false;
}

export type RemoteAppBlockReason = "offline" | "lan_required";

/** Why a remote-app session may not open, or null when it may. */
export function remoteAppBlockReason(input: {
  connected: boolean;
  appleLanOnly: boolean;
  connection: ConnectionLike | null | undefined;
}): RemoteAppBlockReason | null {
  if (!input.connected) return "offline";
  if (input.appleLanOnly && !isLanActiveConnection(input.connection)) return "lan_required";
  return null;
}

export const REMOTE_APP_LAN_REQUIRED_MESSAGE =
  "Individual app streaming works only over your local network on iPhone and iPad.";

export const REMOTE_APP_CONSENT_TITLE = "Share this app's screen?";
export const REMOTE_APP_CONSENT_BODY =
  "Amble shows the selected app window from your computer here and can send keyboard, pointer and scroll input when the host grants control. The host shows a capture indicator while it is streaming.";
export const REMOTE_APP_CONSENT_ACTION = "Start viewing";
export const REMOTE_APP_LIVE_LABEL = "Live";
