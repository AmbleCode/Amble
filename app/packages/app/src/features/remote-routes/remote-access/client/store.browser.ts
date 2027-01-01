import { OwnerConnectionOfferSchema } from "@getpaseo/protocol/owner-lan";
import { z } from "zod";
import { RemoteOfferSchema, ReceivedPermissionsSchema } from "@getpaseo/protocol/remote-access";
import type { EnrollmentRecord } from "./enrollment-client";
import { matchesOwnerPairingIdentity } from "./contracts";
import { savedRecordAsViewer } from "./saved-viewer";
import {
  forgetBrowserLanOffer,
  readBrowserLanOffer,
  saveBrowserLanOffer,
} from "./browser-lan-store";

const storageKey = "lyre.owner.browser-hosts.v1";
let mutations = Promise.resolve();
function mutate<T>(operation: () => Promise<T>): Promise<T> {
  const result = mutations.then(operation);
  mutations = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}
const recordsSchema = z
  .array(
    z
      .object({
        principalId: z.string().min(1).max(200),
        accountPaired: z.boolean().optional(),
        label: z.string().max(80),
        credential: z.string().min(1).max(128),
        permissions: ReceivedPermissionsSchema,
        offer: OwnerConnectionOfferSchema,
        relayOffer: RemoteOfferSchema.optional(),
      })
      .strict(),
  )
  .max(16);

export function records(): EnrollmentRecord[] {
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (raw && raw.length > 65536) throw new Error();
    if (!raw) return [];
    const parsed = recordsSchema.parse(JSON.parse(raw));
    // A saved Developer connection is read as a Viewer and written back as one on load.
    const converted = parsed.map(savedRecordAsViewer);
    if (converted.some((record, index) => record !== parsed[index]))
      window.localStorage.setItem(storageKey, JSON.stringify(converted));
    return converted;
  } catch {
    throw new Error("OWNER_STORAGE_UNAVAILABLE");
  }
}

export async function checkBrowserOwnerCapacity(serverId: string) {
  const current = records();
  if (current.length >= 16 && !current.some((record) => record.offer.serverId === serverId))
    throw new Error("OWNER_HOST_LIMIT");
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(current));
  } catch {
    throw new Error("OWNER_STORAGE_UNAVAILABLE");
  }
}

export async function saveBrowserOwnerRecord(record: EnrollmentRecord) {
  return mutate(() => writeBrowserOwnerRecord(record));
}
async function writeBrowserOwnerRecord(record: EnrollmentRecord) {
  await checkBrowserOwnerCapacity(record.offer.serverId);
  const next = recordsSchema.parse([
    ...records().filter((item) => item.offer.serverId !== record.offer.serverId),
    record,
  ]);
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    throw new Error("OWNER_STORAGE_UNAVAILABLE");
  }
}

export async function readBrowserOwnerRecord(serverId: string): Promise<EnrollmentRecord> {
  const record = records().find((item) => item.offer.serverId === serverId);
  if (!record) throw new Error("OWNER_REPAIR_REQUIRED");
  const lanOffer = readBrowserLanOffer(record);
  return { ...record, ...(lanOffer ? { lanOffer } : {}) };
}

export async function saveBrowserOwnerLanOffer(
  expected: EnrollmentRecord,
  offer: import("@getpaseo/protocol/owner-lan").OwnerLanOffer | null,
) {
  saveBrowserLanOffer(
    expected,
    offer,
    records().find((item) => item.offer.serverId === expected.offer.serverId),
  );
}

export function forgetBrowserOwnerRecord(
  serverId: string,
  expected?: EnrollmentRecord,
  beforeForget?: () => Promise<void>,
) {
  return mutate(async () => {
    try {
      const current = records().find((item) => item.offer.serverId === serverId);
      if (
        expected &&
        (!current ||
          current.credential !== expected.credential ||
          !matchesOwnerPairingIdentity(current, expected))
      )
        return false;
      await beforeForget?.();
      window.localStorage.setItem(
        storageKey,
        JSON.stringify(records().filter((item) => item.offer.serverId !== serverId)),
      );
      forgetBrowserLanOffer(serverId);
      return true;
    } catch {
      throw new Error("OWNER_STORAGE_UNAVAILABLE");
    }
  });
}
