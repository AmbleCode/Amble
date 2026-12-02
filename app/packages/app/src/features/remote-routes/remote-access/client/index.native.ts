import Constants from "expo-constants";
import { fetch as nativeFetch } from "expo/fetch";
import { Platform } from "react-native";
import {
  requestNearbyOwner as sendNearbyRequest,
  requestDirectOwner as sendDirectRequest,
  verifyNearbyOwner as verifyNearby,
  describeNearbyClient,
} from "@getpaseo/client/internal/owner-nearby";
import { createOwnerEnrollmentClient } from "./enrollment-client";
import type { DaemonTransportFactory } from "@getpaseo/client/internal/daemon-client-transport-types";
import { ownerRequest } from "./owner-channel";
import {
  matchesOwnerPairingIdentity,
  type OwnerEnrollmentClient,
  type OwnerPairingIdentity,
} from "./contracts";
export type { OwnerPairingIdentity } from "./contracts";
import { createOwnerHostManager } from "./management-client";
export type { OwnerHostManagementInput } from "./management-client";
import {
  checkOwnerCapacity,
  saveOwnerRecord,
  forgetOwnerRecord,
  readOwnerRecord,
  allOwnerRecords,
} from "./store.native";
export const manageOwnerHost = createOwnerHostManager({
  read: readOwnerRecord,
  request: (record, input) => ownerRequest(record.offer, input, 65536, record),
});
/** Public metadata only. SecureStore never returns credentials to the registry. */
export async function listSavedOwnerConnections() {
  return (await allOwnerRecords()).map((record) => ({
    serverId: record.offer.serverId,
    offer: record.offer,
    accountPaired: record.accountPaired,
    principalId: record.principalId,
  }));
}
export async function updateOwnerSavedPairings() {
  for (const record of await allOwnerRecords())
    await ownerRequest(
      record.offer,
      { type: "lyre.owner.link", credential: record.credential },
      undefined,
      record,
    );
}
import { ownerTransport } from "./transport.native";
import { pinnedOwnerPreviewOffer } from "@getpaseo/protocol/owner-preview";

export { discoverNearbyOwnerHosts, forgetNearbyOwnerHosts } from "./native-discovery";
export { saveOwnerAccountRelayRoute } from "./store.native";

let previewCleanup: ((serverId: string) => Promise<void>) | undefined;
export function registerRemotePreviewCleanup(cleanup: (serverId: string) => Promise<void>) {
  previewCleanup = cleanup;
  return () => {
    if (previewCleanup === cleanup) previewCleanup = undefined;
  };
}
export async function closeRemotePreviewsForHost(serverId: string) {
  await previewCleanup?.(serverId);
}
const deviceModel = () =>
  (Constants.deviceName ?? "").trim() ||
  (Constants.platform?.model ?? "").trim() ||
  `${Platform.OS} device`;
/** Native transport adapter only: never expose this record to app content or public UI. */
export async function resolveNativeRemotePreview(
  serverId: string,
  options?: {
    /**
     * COMPAT(previewOverlayDirect): the caller has confirmed the host advertises the overlay
     * direct preview listener. An older host keeps its strict request schema and never sees it.
     */
    overlayDirect?: boolean;
  },
) {
  const record = await readOwnerRecord(serverId);
  // Ask the host for its current offer on every open so a relay-paired device
  // learns the host's LAN endpoint and can prefer direct preview on the same
  // network, falling back to relay when it is remote.
  const offer = pinnedOwnerPreviewOffer(
    await ownerRequest(
      record.offer,
      {
        type: "lyre.owner.preview-offer",
        credential: record.credential,
        ...(options?.overlayDirect === true ? { overlayDirect: true as const } : {}),
      },
      4096,
      record,
    ),
    record.offer,
  );
  const current = await readOwnerRecord(serverId);
  if (
    current.credential !== record.credential ||
    JSON.stringify(current.offer) !== JSON.stringify(record.offer)
  )
    throw new Error("PREVIEW_REMOTE_AUTHORITY_REPLACED");
  return { ...record, offer };
}
const client = createOwnerEnrollmentClient({
  request: ownerRequest,
  checkCapacity: checkOwnerCapacity,
  save: saveOwnerRecord,
  forget: (serverId, expected) => forgetOwnerRecord(serverId, expected),
  closePreviews: closeRemotePreviewsForHost,
  deviceModel,
});
export function getOwnerEnrollmentClient(): OwnerEnrollmentClient {
  return client;
}
export function createNativeOwnerTransportFactory(
  serverId: string,
  expectedEndpoint?: string,
): DaemonTransportFactory {
  return () => ownerTransport(serverId, expectedEndpoint);
}
/**
 * Tell the host to revoke this device's own principal so its paired list drops
 * the entry. Best-effort: an unreachable host cannot be told, and the local
 * removal must still succeed. The credential only ever authenticates this
 * device, so the host derives the revoked principal from it.
 */
export async function revokeSelfOnOwnerHost(serverId: string) {
  const record = await readOwnerRecord(serverId);
  await ownerRequest(
    record.offer,
    { type: "lyre.owner.revoke", credential: record.credential },
    4096,
    record,
  );
}
export async function forgetNativeOwnerHost(serverId: string, expected?: OwnerPairingIdentity) {
  if (expected) {
    const record = await readOwnerRecord(serverId).catch((error: unknown) => {
      if (error instanceof Error && error.message === "OWNER_REPAIR_REQUIRED") return null;
      throw error;
    });
    if (!record || !matchesOwnerPairingIdentity(record, expected)) return;
    if (!(await forgetOwnerRecord(serverId, record, () => closeRemotePreviewsForHost(serverId))))
      return;
    await ownerRequest(
      record.offer,
      { type: "lyre.owner.revoke", credential: record.credential },
      4096,
      record,
    ).catch(() => undefined);
    return;
  }
  await revokeSelfOnOwnerHost(serverId).catch(() => undefined);
  await closeRemotePreviewsForHost(serverId);
  await forgetOwnerRecord(serverId);
}

// React Native's global fetch does not provide the bounded response stream used by pairing.
export function verifyNearbyOwner(input: { baseUrl: string; code: string }, signal?: AbortSignal) {
  return verifyNearby(input, signal, nativeFetch as typeof fetch);
}
export function requestNearbyOwner(input: { baseUrl: string }, signal?: AbortSignal) {
  return sendNearbyRequest(
    { ...input, client: describeNearbyClient(deviceModel(), Platform.OS) },
    signal,
    nativeFetch as typeof fetch,
  );
}

export function requestDirectOwner(input: { baseUrl: string }, signal?: AbortSignal) {
  return sendDirectRequest(input, signal, nativeFetch as typeof fetch);
}
