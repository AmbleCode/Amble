import { isPaidTier } from "../../account-billing/entitlements/tier-limits.js";

/**
 * Direct connections (LAN, overlay) never cost relay traffic, so every tier may use them.
 * Any other known transport needs a paid tier: Free remote desktop off the local network
 * is not offered, so it cannot spend relay or TURN capacity. The tier table refuses Free
 * relayed app previews the same way (Design.md, 2026-11-15); this function is the stream and
 * whole-desktop gate.
 */
export function allowsDesktopRelay(
  transport: "relay" | "direct" | "hub" | undefined,
  paidTier: string | null | undefined,
): boolean {
  return transport === "direct" || (transport !== undefined && isPaidTier(paidTier));
}
