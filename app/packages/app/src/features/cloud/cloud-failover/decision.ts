import type { CloudFailoverCode } from "./contract";

export const CLOUD_FAILOVER_GRACE_MS = 3_000;
export const CLOUD_FAILOVER_COOLDOWN_MS = 60_000;

export type CloudFailoverConnectionStatus = "idle" | "connecting" | "online" | "offline" | "error";

const RESTRICTED_PREFIXES = ["/shared-app", "/preview"] as const;

export function isRestrictedCloudFailoverRoute(pathname: string): boolean {
  return RESTRICTED_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
  );
}

export interface CloudFailoverDecisionInput {
  /**
   * This device's built-in daemon, when it has one. Native phones have no local
   * daemon; their main computer is the saved host currently selected.
   */
  localServerId: string | null;
  /** False while a desktop's built-in daemon identity is still loading. Native resolves to null. */
  localIdResolved: boolean;
  selectedServerId: string | null;
  /** The host already used for Cloud fallback, so the watcher never loops cloud-to-cloud. */
  cloudHostServerId: string | null;
  connectionStatus: CloudFailoverConnectionStatus;
  authFailureReason: "password_required" | "incorrect_password" | null;
  pathname: string;
  offlineForMs: number;
  attemptActive: boolean;
  cooldownUntil: number;
  now: number;
}

export function isCloudFailoverSource(input: {
  localServerId: string | null;
  selectedServerId: string | null;
  cloudHostServerId: string | null;
}): boolean {
  if (!input.selectedServerId) return false;
  if (input.cloudHostServerId && input.selectedServerId === input.cloudHostServerId) return false;
  if (input.localServerId && input.selectedServerId !== input.localServerId) return false;
  return true;
}

/**
 * Failover is for the selected main computer becoming unreachable: the built-in
 * local daemon on desktop, or the saved host currently open on a phone. A
 * manually selected different remote host on desktop, a connecting host, an
 * authentication prompt, an app-only route, an in-flight attempt or a cooldown
 * all suppress it.
 */
export function shouldStartCloudFailover(input: CloudFailoverDecisionInput): boolean {
  if (!input.localIdResolved) return false;
  if (!isCloudFailoverSource(input)) return false;
  if (input.authFailureReason !== null) return false;
  if (input.connectionStatus !== "offline" && input.connectionStatus !== "error") return false;
  if (input.offlineForMs < CLOUD_FAILOVER_GRACE_MS) return false;
  if (isRestrictedCloudFailoverRoute(input.pathname)) return false;
  if (input.attemptActive) return false;
  if (input.now < input.cooldownUntil) return false;
  return true;
}

/** The original PC remains the source after navigation to cloud. */
export function shouldReturnCloudWork(input: {
  sourceServerId: string | null;
  connectionStatus: CloudFailoverConnectionStatus;
  authFailureReason: string | null;
  pathname: string;
  attempted: boolean;
}): boolean {
  return (
    !!input.sourceServerId &&
    input.connectionStatus === "online" &&
    !input.authFailureReason &&
    !input.attempted &&
    !isRestrictedCloudFailoverRoute(input.pathname)
  );
}

export function cloudFailoverMessage(code: CloudFailoverCode): string {
  switch (code) {
    case "CLOUD_FALLBACK_DISABLED":
      return "Cloud fallback is turned off. Check cloud settings in Amble on your computer.";
    case "CLOUD_FALLBACK_NO_COMPUTER":
      return "No cloud computer is set up yet. Set a monthly spending limit under Cloud settings in Amble, and one is created automatically next time.";
    case "CLOUD_FALLBACK_NOT_READY":
      return "Your cloud computer is not ready yet. Try again in a moment.";
    case "CLOUD_FALLBACK_AUTH_REQUIRED":
      return "Sign in to your Amble account to use cloud fallback.";
    case "CLOUD_FALLBACK_SUBSCRIPTION_REQUIRED":
      return "Cloud access is not active on this account.";
    case "CLOUD_FALLBACK_DENIED":
      return "This account cannot start the cloud computer.";
    case "CLOUD_FALLBACK_START_FAILED":
      return "The cloud computer could not start.";
    case "CLOUD_FALLBACK_TIMEOUT":
      return "The cloud computer took too long to start. Try again from cloud settings in Amble on your computer.";
    case "CLOUD_FALLBACK_UNAVAILABLE":
      return "Your cloud computer is unavailable right now. Your local computer is still saved.";
    case "CLOUD_FALLBACK_CANCELLED":
      return "";
  }
}
