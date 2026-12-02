import { OwnerLanOfferSchema, type OwnerLanOffer } from "@getpaseo/protocol/owner-lan";
import { authenticatedOwnerLanOffer } from "@getpaseo/client/internal/owner-routing";
import { z } from "zod";
import type { EnrollmentRecord } from "./enrollment-client";

const key = "lyre.owner.browser-lan-routes.v1";
const routesSchema = z
  .array(z.object({ serverId: z.string().min(1).max(200), offer: OwnerLanOfferSchema }).strict())
  .max(16);

function routes() {
  try {
    const raw = window.localStorage.getItem(key);
    if (raw && raw.length > 16_384) return [];
    return raw ? routesSchema.parse(JSON.parse(raw)) : [];
  } catch {
    // Optional route state must never make a saved relay pairing unusable.
    return [];
  }
}

export function readBrowserLanOffer(record: EnrollmentRecord): OwnerLanOffer | undefined {
  const raw = routes().find((item) => item.serverId === record.offer.serverId)?.offer;
  if (!raw) return undefined;
  try {
    return authenticatedOwnerLanOffer(raw, record.offer);
  } catch {
    return undefined;
  }
}

export function saveBrowserLanOffer(
  expected: EnrollmentRecord,
  offer: OwnerLanOffer | null,
  current: EnrollmentRecord | undefined,
) {
  if (
    !current ||
    current.principalId !== expected.principalId ||
    current.credential !== expected.credential ||
    JSON.stringify(current.offer) !== JSON.stringify(expected.offer)
  )
    throw new Error("OWNER_IDENTITY_DENIED");
  if (offer) authenticatedOwnerLanOffer(offer, current.offer);
  const next = routes().filter((item) => item.serverId !== expected.offer.serverId);
  if (offer) next.push({ serverId: expected.offer.serverId, offer });
  try {
    window.localStorage.setItem(key, JSON.stringify(routesSchema.parse(next)));
  } catch {
    // A cache write failure falls back to the existing relay next time.
  }
}

export function forgetBrowserLanOffer(serverId: string) {
  try {
    window.localStorage.setItem(
      key,
      JSON.stringify(routes().filter((item) => item.serverId !== serverId)),
    );
  } catch {
    // The owner credential is removed separately; this address has no authority.
  }
}
