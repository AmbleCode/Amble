import { OwnerConnectionOfferSchema, OwnerLanOfferSchema } from "@getpaseo/protocol/owner-lan";
import { app, safeStorage } from "electron";
import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  OwnerOverlayOfferSchema,
  RemotePermissionsSchema,
  RemoteOfferSchema,
  type OwnerOverlayOffer,
  type RemoteOffer,
} from "@getpaseo/protocol/remote-access";
import {
  ownerOverlayOfferFromReady,
  authenticatedOwnerLanOffer,
  ownerRelayOfferFromReady,
} from "@getpaseo/client/internal/owner-routing";
import { DeveloperScopeSchema } from "@getpaseo/protocol/developer-access";
import { savedRecordAsViewer } from "./saved-viewer.js";
const RecordSchema = z.object({
  principalId: z.string(),
  accountPaired: z.boolean().optional(),
  label: z.string(),
  permissions: RemotePermissionsSchema,
  credential: z.string(),
  offer: OwnerConnectionOfferSchema,
  relayOffer: RemoteOfferSchema.optional(),
  lanOffer: OwnerLanOfferSchema.optional(),
  overlayOffer: OwnerOverlayOfferSchema.optional(),
  developer: DeveloperScopeSchema.optional(),
});
export type OwnerConnection = z.infer<typeof RecordSchema>;
export const OwnerEnrollmentSchema = RecordSchema.omit({
  offer: true,
  relayOffer: true,
  lanOffer: true,
  overlayOffer: true,
});
function file() {
  return path.join(app.getPath("userData"), "remote-owner-connections.enc");
}
export function requireOwnerStorage() {
  if (
    !safeStorage.isEncryptionAvailable() ||
    (process.platform === "linux" && safeStorage.getSelectedStorageBackend() === "basic_text")
  )
    throw new Error("OWNER_SECURE_STORAGE_UNAVAILABLE");
}
export function ownerConnections(): OwnerConnection[] {
  // A fresh profile has no secret to decrypt. Do not initialize macOS Keychain
  // just to enumerate an empty owner list during desktop startup.
  if (!existsSync(file())) return [];
  requireOwnerStorage();
  const parsed = z
    .array(RecordSchema)
    .max(256)
    .parse(JSON.parse(safeStorage.decryptString(readFileSync(file()))));
  // A saved Developer connection is read as a Viewer and written back as one on load.
  const converted = parsed.map(savedRecordAsViewer);
  if (converted.some((record, index) => record !== parsed[index])) {
    const target = file(),
      temporary = target + ".tmp";
    try {
      writeFileSync(temporary, safeStorage.encryptString(JSON.stringify(converted)), {
        mode: 0o600,
      });
      renameSync(temporary, target);
    } catch {
      // The narrowed records are still returned; the next save persists them.
    }
  }
  return converted;
}
export function saveOwner(connection: OwnerConnection) {
  requireOwnerStorage();
  const records = ownerConnections().filter((c) => c.offer.serverId !== connection.offer.serverId);
  if (records.length >= 256) throw new Error("OWNER_CONNECTION_LIMIT");
  const target = file(),
    temporary = target + ".tmp";
  writeFileSync(temporary, safeStorage.encryptString(JSON.stringify([...records, connection])), {
    mode: 0o600,
  });
  renameSync(temporary, target);
}

export function forgetOwner(serverId: string, expected?: OwnerConnection): boolean {
  if (!existsSync(file())) return false;
  requireOwnerStorage();
  const records = ownerConnections();
  const current = records.find((record) => record.offer.serverId === serverId);
  if (
    expected &&
    (!current ||
      current.credential !== expected.credential ||
      current.principalId !== expected.principalId ||
      current.accountPaired !== expected.accountPaired ||
      JSON.stringify(current.offer) !== JSON.stringify(expected.offer))
  )
    return false;
  const remaining = records.filter((c) => c.offer.serverId !== serverId);
  const target = file(),
    temporary = target + ".tmp";
  writeFileSync(temporary, safeStorage.encryptString(JSON.stringify(remaining)), { mode: 0o600 });
  renameSync(temporary, target);
  return true;
}

export function saveOwnerRelayOffer(expected: OwnerConnection, relayOffer: RemoteOffer | null) {
  ownerRelayOfferFromReady({ type: "lyre.owner.ready", relayOffer }, expected.offer);
  const current = ownerConnections().find(
    (record) => record.offer.serverId === expected.offer.serverId,
  );
  if (
    !current ||
    current.credential !== expected.credential ||
    current.principalId !== expected.principalId ||
    JSON.stringify(current.offer) !== JSON.stringify(expected.offer)
  )
    throw new Error("OWNER_IDENTITY_DENIED");
  if (!("kind" in current.offer)) return;
  const { relayOffer: previous, ...record } = current;
  if (JSON.stringify(previous ?? null) === JSON.stringify(relayOffer)) return;
  saveOwner({ ...record, ...(relayOffer ? { relayOffer } : {}) });
}

/**
 * Persist a learned overlay route with the same compare-and-set guard as the relay
 * route. Absent metadata is never written; explicit null withdraws the stored route.
 */
export function saveOwnerOverlayOffer(
  expected: OwnerConnection,
  overlayOffer: OwnerOverlayOffer | null,
) {
  ownerOverlayOfferFromReady({ type: "lyre.owner.ready", overlayOffer }, expected.offer);
  const current = ownerConnections().find(
    (record) => record.offer.serverId === expected.offer.serverId,
  );
  if (
    !current ||
    current.credential !== expected.credential ||
    current.principalId !== expected.principalId ||
    JSON.stringify(current.offer) !== JSON.stringify(expected.offer)
  )
    throw new Error("OWNER_IDENTITY_DENIED");
  const { overlayOffer: previous, ...record } = current;
  if (JSON.stringify(previous ?? null) === JSON.stringify(overlayOffer)) return;
  saveOwner({ ...record, ...(overlayOffer ? { overlayOffer } : {}) });
}

/** Persist a pinned LAN route learned after owner or developer admission. */
export function saveOwnerLanOffer(
  expected: OwnerConnection,
  lanOffer: import("@getpaseo/protocol/owner-lan").OwnerLanOffer | null,
) {
  if (lanOffer) authenticatedOwnerLanOffer(lanOffer, expected.offer);
  const current = ownerConnections().find(
    (record) => record.offer.serverId === expected.offer.serverId,
  );
  if (
    !current ||
    current.credential !== expected.credential ||
    current.principalId !== expected.principalId ||
    JSON.stringify(current.offer) !== JSON.stringify(expected.offer)
  )
    throw new Error("OWNER_IDENTITY_DENIED");
  const { lanOffer: previous, ...record } = current;
  if (JSON.stringify(previous ?? null) === JSON.stringify(lanOffer)) return;
  saveOwner({ ...record, ...(lanOffer ? { lanOffer } : {}) });
}
