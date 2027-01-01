import { z } from "zod";
import { canonicalAmbleLinkScheme } from "./amble-link-scheme.js";
import { OWNER_LAN_ENROLLMENT_KINDS } from "./lyre-wire-names.js";
import {
  RemoteOfferSchema,
  ReceivedPermissionsSchema,
  OwnerInvitationSchema,
  OwnerOverlayOfferSchema,
} from "./remote-access.js";
import { AuthenticatedOwnerLanOfferSchema } from "./owner-route.js";

import type { OwnerLanConfig } from "./host-config.js";
export {
  OwnerLanSelectionSchema,
  OwnerLanConfigSchema,
  type OwnerLanSelection,
  type OwnerLanConfig,
} from "./host-config.js";

/** This offer establishes trust only when transferred by QR or an authenticated channel. */
export const OwnerLanOfferSchema = AuthenticatedOwnerLanOfferSchema;
export const OwnerConnectionOfferSchema = z.union([
  RemoteOfferSchema,
  OwnerLanOfferSchema,
  OwnerOverlayOfferSchema,
]);
export const OwnerLanInvitationSchema = z
  .object({
    kind: z.enum(OWNER_LAN_ENROLLMENT_KINDS),
    code: z.string().regex(/^\d{6}$/),
    offer: OwnerLanOfferSchema,
    permissions: ReceivedPermissionsSchema,
  })
  .strict();
export const OwnerEnrollmentInvitationSchema = z.union([
  OwnerInvitationSchema,
  OwnerLanInvitationSchema,
]);
export type OwnerEnrollmentInvitation = z.infer<typeof OwnerEnrollmentInvitationSchema>;
export type OwnerLanOffer = z.infer<typeof OwnerLanOfferSchema>;
export type OwnerConnectionOffer = z.infer<typeof OwnerConnectionOfferSchema>;
export function requireOwnerLanEndpoint(
  offer: OwnerConnectionOffer,
  expectedEndpoint?: string,
): void {
  if (
    expectedEndpoint !== undefined &&
    (!("kind" in offer) || `${offer.endpoint.address}:${offer.endpoint.port}` !== expectedEndpoint)
  )
    throw new Error("OWNER_REPAIR_REQUIRED");
}
export const OWNER_LAN_PATH = "/api/owner-lan/connect";
/** Browser upgrade proof is a short-lived HMAC of the paired credential hash. */
export const OWNER_BROWSER_LAN_PROOF_CONTEXT = "lyre.browser.owner-lan.v1";
export const OWNER_BROWSER_LAN_PROOF_WINDOW_MS = 120_000;
export function ownerBrowserLanProofMessage(serverId: string, window: number): string {
  return `${OWNER_BROWSER_LAN_PROOF_CONTEXT}\0${serverId}\0${window}`;
}
export interface OwnerLanState {
  saved: OwnerLanConfig;
  effective: { interfaceName: string; address: string; port?: number } | null;
  choices: Array<{ interfaceName: string; address: string }>;
  locked: boolean;
  active: boolean;
  restartRequired: boolean;
  /** COMPAT(ownerLanDefaulted): added 2026-09-16, remove after 2027-03-16. */
  defaulted?: boolean;
  /**
   * COMPAT(ownerLanOverlay): added 2026-09-21, remove after 2027-03-21.
   * A detected tailnet-compatible overlay adapter, reported separately from
   * nearby eligibility. It is never a `choices` entry or a saved selection.
   * `enabled`/`active`/`code` describe the reconnect listener; older hosts omit them.
   */
  overlay?: {
    interfaceName: string;
    address: string;
    enabled?: boolean;
    active?: boolean;
    code?: string;
    /** Consent the running listener was started with; differs from `enabled` until restart. */
    applied?: boolean;
  } | null;
  code?: string;
}
export function ownerLanPinLink(raw: unknown): string {
  const pin = OwnerLanOfferSchema.parse(raw);
  const bytes = new TextEncoder().encode(JSON.stringify(pin));
  const binary = Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
  return (
    "amble://owner-lan#pin=" +
    btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "")
  );
}
/** Call only on owner-transferred QR/text, never on discovery or a network response. */
export function parseOwnerLanPin(raw: string): OwnerLanOffer {
  if (raw.length > 4096) throw new Error("OWNER_REPAIR_REQUIRED");
  try {
    const value = canonicalAmbleLinkScheme(raw.trim());
    if (value.startsWith("{")) return OwnerLanOfferSchema.parse(JSON.parse(value));
    if (!value.startsWith("amble://owner-lan#pin=")) throw new Error();
    const encoded = value
      .slice("amble://owner-lan#pin=".length)
      .replaceAll("-", "+")
      .replaceAll("_", "/");
    const binary = atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, "="));
    return OwnerLanOfferSchema.parse(
      JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(
          Uint8Array.from(binary, (c) => c.charCodeAt(0)),
        ),
      ),
    );
  } catch {
    throw new Error("OWNER_REPAIR_REQUIRED");
  }
}
