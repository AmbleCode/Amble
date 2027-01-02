import {
  OwnerConnectionOfferSchema,
  OwnerLanOfferSchema,
  type OwnerLanOffer,
} from "@getpaseo/protocol/owner-lan";
import * as SecureStore from "expo-secure-store";
import * as Crypto from "expo-crypto";
import { z } from "zod";
import { matchesOwnerPairingIdentity } from "./contracts";
import {
  OwnerOverlayOfferSchema,
  ReceivedPermissionsSchema,
  RemoteOfferSchema,
  type OwnerOverlayOffer,
  type RemoteOffer,
} from "@getpaseo/protocol/remote-access";
import {
  assertOwnerOverlayOfferIdentity,
  authenticatedOwnerLanOffer,
  ownerRelayOfferFromReady,
} from "@getpaseo/client/internal/owner-routing";

import { savedRecordAsViewer } from "./saved-viewer";

const RecordSchema = z
  .object({
    principalId: z.string().min(1).max(200),
    accountPaired: z.boolean().optional(),
    label: z.string().max(80),
    credential: z.string().min(1).max(128),
    permissions: ReceivedPermissionsSchema,
    offer: OwnerConnectionOfferSchema,
    relayOffer: RemoteOfferSchema.optional(),
    lanOffer: OwnerLanOfferSchema.optional(),
    overlayOffer: OwnerOverlayOfferSchema.optional(),
  })
  .strict();
export type OwnerRecord = z.infer<typeof RecordSchema>;
const IndexSchema = z.array(z.string().regex(/^[a-f0-9]{64}$/)).max(16);
const indexKey = "lyre.owner.hosts.v1";
const options = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const keyFor = (id: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, id);
let mutations = Promise.resolve();
function mutate<T>(operation: () => Promise<T>): Promise<T> {
  const result = mutations.then(operation);
  mutations = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}
export async function allOwnerRecords() {
  const result: OwnerRecord[] = [];
  for (const key of await index()) {
    const raw = await readItem("lyre.owner." + key);
    // An interrupted removal leaves an index entry without its item; it must not
    // hide the other computers.
    if (!raw) continue;
    const record = await readAsViewer(key, RecordSchema.parse(JSON.parse(raw)));
    if ((await keyFor(record.offer.serverId)) !== key) throw new Error("OWNER_IDENTITY_DENIED");
    result.push(record);
  }
  return result;
}
/** A saved Developer connection is read as a Viewer and written back as one on load. */
async function readAsViewer(key: string, record: OwnerRecord): Promise<OwnerRecord> {
  const converted = savedRecordAsViewer(record);
  if (converted !== record) {
    try {
      await SecureStore.setItemAsync("lyre.owner." + key, JSON.stringify(converted), options);
    } catch {
      // Reading still returns the narrowed record; the next save persists it.
    }
  }
  return converted;
}
/**
 * A locked phone refuses the read, which passes on unlock. Only a missing item, which
 * reads as null, means the saved pairing is gone.
 */
async function readItem(key: string) {
  try {
    return await SecureStore.getItemAsync(key, options);
  } catch (cause) {
    throw new Error("OWNER_STORAGE_UNAVAILABLE", { cause });
  }
}
async function index() {
  if (!(await SecureStore.isAvailableAsync())) throw new Error("OWNER_STORAGE_UNAVAILABLE");
  const raw = await readItem(indexKey);
  return raw ? IndexSchema.parse(JSON.parse(raw)) : [];
}
export async function checkOwnerCapacity(serverId: string) {
  const key = await keyFor(serverId),
    keys = await index();
  if (!keys.includes(key) && keys.length >= 16) throw new Error("OWNER_HOST_LIMIT");
}
export function saveOwnerRecord(record: OwnerRecord) {
  return mutate(() => writeOwnerRecord(record));
}
async function writeOwnerRecord(record: OwnerRecord) {
  const parsed = RecordSchema.parse(record);
  await checkOwnerCapacity(parsed.offer.serverId);
  const raw = JSON.stringify(parsed);
  if (raw.length > 2048) throw new Error("OWNER_RECORD_LIMIT");
  const key = await keyFor(parsed.offer.serverId),
    keys = await index();
  await SecureStore.setItemAsync("lyre.owner." + key, raw, options);
  if (!keys.includes(key))
    await SecureStore.setItemAsync(indexKey, JSON.stringify([...keys, key]), options);
}
export async function readOwnerRecord(serverId: string): Promise<OwnerRecord> {
  await index();
  const raw = await readItem("lyre.owner." + (await keyFor(serverId)));
  if (!raw) throw new Error("OWNER_REPAIR_REQUIRED");
  const record = await readAsViewer(await keyFor(serverId), RecordSchema.parse(JSON.parse(raw)));
  if (record.offer.serverId !== serverId) throw new Error("OWNER_IDENTITY_DENIED");
  return record;
}
export function forgetOwnerRecord(
  serverId: string,
  expected?: OwnerRecord,
  beforeForget?: () => Promise<void>,
) {
  return mutate(async () => {
    const key = await keyFor(serverId);
    if (expected) {
      const raw = await SecureStore.getItemAsync("lyre.owner." + key, options);
      if (!raw) return false;
      const current = RecordSchema.parse(JSON.parse(raw));
      if (
        current.credential !== expected.credential ||
        !matchesOwnerPairingIdentity(current, expected)
      )
        return false;
    }
    await beforeForget?.();
    await SecureStore.deleteItemAsync("lyre.owner." + key, options);
    await SecureStore.setItemAsync(
      indexKey,
      JSON.stringify((await index()).filter((id) => id !== key)),
      options,
    );
    return true;
  });
}

/** Serialize with enrollment/removal so a late handshake cannot restore old authority. */
export function saveOwnerRelayOffer(expected: OwnerRecord, relayOffer: RemoteOffer | null) {
  return mutate(async () => {
    ownerRelayOfferFromReady({ type: "lyre.owner.ready", relayOffer }, expected.offer);
    const current = await readOwnerRecord(expected.offer.serverId);
    if (
      current.credential !== expected.credential ||
      current.principalId !== expected.principalId ||
      JSON.stringify(current.offer) !== JSON.stringify(expected.offer)
    )
      throw new Error("OWNER_IDENTITY_DENIED");
    if (!("kind" in current.offer)) return;
    const { relayOffer: previous, ...record } = current;
    if (JSON.stringify(previous ?? null) === JSON.stringify(relayOffer)) return;
    await writeOwnerRecord({ ...record, ...(relayOffer ? { relayOffer } : {}) });
  });
}

/**
 * Adopt the relay address the signed-in account lists for an account-paired computer.
 * Only the address changes: the credential, principal and pinned identity stay, so the
 * host still decides admission. Returns whether the saved route changed.
 */
export function saveOwnerAccountRelayRoute(relayOffer: RemoteOffer, isCurrent: () => boolean) {
  return mutate(async () => {
    const relay = RemoteOfferSchema.parse(relayOffer);
    const current = await readOwnerRecord(relay.serverId);
    if (!current.accountPaired) return false;
    ownerRelayOfferFromReady({ type: "lyre.owner.ready", relayOffer: relay }, current.offer);
    const nearby = "kind" in current.offer;
    const saved = nearby ? current.relayOffer : current.offer;
    if (!isCurrent() || JSON.stringify(saved) === JSON.stringify(relay)) return false;
    await writeOwnerRecord(
      nearby ? { ...current, relayOffer: relay } : { ...current, offer: relay },
    );
    return true;
  });
}

/**
 * Persist a learned overlay route with the same compare-and-set guard as the relay
 * route. Absent metadata is never written; explicit null withdraws the stored route.
 */
export function saveOwnerOverlayOffer(
  expected: OwnerRecord,
  overlayOffer: OwnerOverlayOffer | null,
) {
  return mutate(async () => {
    assertOwnerOverlayOfferIdentity(overlayOffer, expected.offer);
    const current = await readOwnerRecord(expected.offer.serverId);
    if (
      current.credential !== expected.credential ||
      current.principalId !== expected.principalId ||
      JSON.stringify(current.offer) !== JSON.stringify(expected.offer)
    )
      throw new Error("OWNER_IDENTITY_DENIED");
    const { overlayOffer: previous, ...record } = current;
    if (JSON.stringify(previous ?? null) === JSON.stringify(overlayOffer)) return;
    await writeOwnerRecord({ ...record, ...(overlayOffer ? { overlayOffer } : {}) });
  });
}

/** Serialize learned LAN-route updates with enrollment and removal. */
export function saveOwnerLanOffer(expected: OwnerRecord, lanOffer: OwnerLanOffer | null) {
  return mutate(async () => {
    if (lanOffer) authenticatedOwnerLanOffer(lanOffer, expected.offer);
    const current = await readOwnerRecord(expected.offer.serverId);
    if (
      current.credential !== expected.credential ||
      current.principalId !== expected.principalId ||
      JSON.stringify(current.offer) !== JSON.stringify(expected.offer)
    )
      throw new Error("OWNER_IDENTITY_DENIED");
    const { lanOffer: previous, ...record } = current;
    if (JSON.stringify(previous ?? null) === JSON.stringify(lanOffer)) return;
    await writeOwnerRecord({ ...record, ...(lanOffer ? { lanOffer } : {}) });
  });
}
