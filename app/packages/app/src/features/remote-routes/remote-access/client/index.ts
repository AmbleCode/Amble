import type { RemoteOffer } from "@getpaseo/protocol/remote-access";
import { OWNER_LAN_PATH, type OwnerConnectionOffer } from "@getpaseo/protocol/owner-lan";
import { identityRequest } from "@/features/pairing/client-identity";
import type { DaemonTransportFactory } from "@getpaseo/client/internal/daemon-client-transport-types";
import { getDesktopHost } from "@/desktop/host";
import {
  matchesOwnerPairingIdentity,
  type OwnerEnrollmentClient,
  type OwnerPairingIdentity,
} from "./contracts";
import type { EnrollmentRecord } from "./enrollment-client";
export type { OwnerPairingIdentity } from "./contracts";
import type { PreviewOffer } from "@getpaseo/protocol/client-preview";
import { pinnedOwnerPreviewOffer } from "@getpaseo/protocol/owner-preview";
import { defaultWebSocketFactory } from "@getpaseo/client/internal/daemon-client-websocket-transport";
import {
  openPinnedEncryptedChannel,
  openRelayChannel,
  exchange,
} from "@/utils/native-encrypted-relay";
import { createBrowserLanSocketFactory } from "@/utils/preview-lan-socket.web";
import { createOwnerEnrollmentClient } from "./enrollment-client";
import { createOwnerTransport } from "./admitted-transport";
import {
  checkBrowserOwnerCapacity,
  saveBrowserOwnerRecord,
  readBrowserOwnerRecord,
  forgetBrowserOwnerRecord,
  records,
  saveBrowserOwnerLanOffer,
} from "./store.browser";
import { browserLanProof } from "./browser-lan-proof";
import { readBrowserLanOffer } from "./browser-lan-store";
import { canUpgradeBrowserLanRoute } from "./browser-route-upgrade";
import {
  openDiscoveredOwnerChannel,
  type SavedOwnerRoute,
} from "@getpaseo/client/internal/owner-routing";
import { createOwnerHostManager } from "./management-client";
export type { OwnerHostManagementInput } from "./management-client";

/** The host verifies the saved Owner and the owning-account bearer on every operation. */
export const manageOwnerHost = createOwnerHostManager({
  read: readBrowserOwnerRecord,
  async request(record, input) {
    const channel = await openSavedBrowserChannel(record);
    try {
      return await exchange(channel, input, 65536);
    } finally {
      channel.close();
    }
  },
});
/** Public metadata only. The credential stays in Main or origin-scoped storage. */
export async function listSavedOwnerConnections(): Promise<
  Array<{
    serverId: string;
    offer: OwnerConnectionOffer;
    accountPaired?: boolean;
    principalId?: string;
  }>
> {
  const desktop = getDesktopHost();
  if (desktop) return (await desktop.remoteOwner?.connections()) ?? [];
  return typeof window === "undefined"
    ? []
    : records().map((record) => ({
        serverId: record.offer.serverId,
        offer: record.offer,
        accountPaired: record.accountPaired,
        principalId: record.principalId,
      }));
}
export async function updateOwnerSavedPairings() {
  const desktop = getDesktopHost();
  if (desktop) {
    if (!desktop.remoteOwner?.updateSavedPairings) throw new Error("PAIRING_IDENTITY_REQUIRED");
    await desktop.remoteOwner.updateSavedPairings();
    return;
  }
  for (const record of records())
    await identityRequest(
      record.offer.serverId,
      "owner.link",
      record.credential,
      { type: "lyre.owner.link", credential: record.credential },
      () => openSavedBrowserChannel(record),
      (channel, value) => exchange(channel, value),
    );
}

const openBrowserChannel = async (
  offer: OwnerConnectionOffer,
  signal?: AbortSignal,
  captured?: EnrollmentRecord,
) => {
  if ("kind" in offer) {
    const record = captured ?? (await readBrowserOwnerRecord(offer.serverId));
    if (record.offer.daemonPublicKeyB64 !== offer.daemonPublicKeyB64)
      throw new Error("OWNER_IDENTITY_DENIED");
    const proof = await browserLanProof(record.credential, offer.serverId);
    return openPinnedEncryptedChannel(
      offer,
      `ws://${offer.endpoint.address}:${offer.endpoint.port}${OWNER_LAN_PATH}`,
      signal,
      createBrowserLanSocketFactory("owner-lan-v1", proof),
    );
  }
  return openRelayChannel(offer, defaultWebSocketFactory, signal);
};
/**
 * A saved computer: its learned LAN address, then overlay, then relay. A browser cannot scan
 * the network, so there is no discovery step.
 */
const openSavedBrowserChannel = (record: SavedOwnerRoute, captured?: EnrollmentRecord) =>
  openDiscoveredOwnerChannel(
    record,
    (offer, signal) => openBrowserChannel(offer, signal, captured),
    async () => [],
  );

const browserClient = createOwnerEnrollmentClient({
  async request(offer, input, maxResponseChars) {
    // A browser can use a local route a paired computer has, but cannot pair over one. Say so,
    // instead of reporting the missing saved pairing as damage.
    if ("kind" in offer && (input as { type?: unknown } | null)?.type === "lyre.owner.enroll")
      throw new Error("OWNER_NATIVE_CLIENT_REQUIRED");
    if (
      input &&
      typeof input === "object" &&
      "type" in input &&
      (input.type === "lyre.owner.enroll" ||
        input.type === "lyre.owner.link" ||
        input.type === "lyre.owner.account")
    ) {
      const body = input as Record<string, unknown>;
      let operation: "owner.enroll" | "owner.link" | "owner.account";
      let authority: unknown;
      if (input.type === "lyre.owner.enroll") {
        operation = "owner.enroll";
        authority = body.code;
      } else if (input.type === "lyre.owner.link") {
        operation = "owner.link";
        authority = body.credential;
      } else {
        operation = "owner.account";
        authority = body.accessToken;
      }
      if (typeof authority !== "string") throw new Error("PAIRING_IDENTITY_DENIED");
      return identityRequest(
        offer.serverId,
        operation,
        authority,
        body,
        () => openBrowserChannel(offer),
        (channel, value) => exchange(channel, value, maxResponseChars),
      );
    }
    const channel = await openBrowserChannel(offer);
    try {
      return await exchange(channel, input, maxResponseChars);
    } finally {
      channel.close();
    }
  },
  checkCapacity: checkBrowserOwnerCapacity,
  save: saveBrowserOwnerRecord,
  forget: (serverId, expected) => forgetBrowserOwnerRecord(serverId, expected),
  closePreviews: closeRemotePreviewsForHost,
  deviceModel: () => "Web browser",
});

export function getOwnerEnrollmentClient(): OwnerEnrollmentClient | null {
  const desktop = getDesktopHost();
  if (desktop) {
    const remote = desktop.remoteOwner;
    if (!remote) return null;
    // Electron has no renderer account bearer. Account admission runs in Main with
    // its own live session, so the token argument is deliberately ignored here.
    const enrollAccount = remote.enrollAccount?.bind(remote);
    const enrollWithAccount = enrollAccount
      ? async (input: { offer: OwnerConnectionOffer; accessToken: string }) =>
          enrollAccount({ offer: input.offer })
      : undefined;
    return enrollWithAccount ? { ...remote, enrollWithAccount } : remote;
  }
  return typeof window !== "undefined" ? browserClient : null;
}

/** Browser/native supply admitted transports; Electron uses its main transport manager. */
export function createNativeOwnerTransportFactory(
  serverId: string,
  expectedEndpoint?: string,
): DaemonTransportFactory | null {
  if (getDesktopHost() || typeof window === "undefined") return null;
  return () =>
    createOwnerTransport(serverId, {
      read: readBrowserOwnerRecord,
      open: openBrowserChannel,
      saveLanOffer: saveBrowserOwnerLanOffer,
      canUpgradeLanRoute: async (record, lan, signal) => {
        const saved = await readBrowserOwnerRecord(serverId);
        if (
          saved.principalId !== record.principalId ||
          saved.credential !== record.credential ||
          JSON.stringify(saved.offer) !== JSON.stringify(record.offer)
        )
          throw new Error("OWNER_IDENTITY_DENIED");
        // Route caching is optional and may fail in restricted storage. Only
        // reconnect when the next transport can actually read the new route.
        if (JSON.stringify(saved.lanOffer) !== JSON.stringify(lan)) return false;
        return canUpgradeBrowserLanRoute(record, lan, openBrowserChannel, signal);
      },
      expectedEndpoint,
    });
}

/**
 * Browser origins cannot browse mDNS; Electron searches through its main-process
 * bridge and native clients resolve this through `index.native`. Keeping the
 * signature here lets shared callers typecheck against one entry point.
 */
export async function discoverNearbyOwnerHosts(_options?: {
  force?: boolean;
  maxAgeMs?: number;
}): Promise<unknown> {
  throw new Error("NET_DISCOVERY_BLOCKED");
}
/**
 * Tell the host to revoke this browser's own principal so its paired list drops
 * the entry. Best-effort: an unreachable host cannot be told, and the local
 * removal must still succeed. The credential only authenticates this device.
 */
export async function revokeBrowserOwnerSelf(serverId: string): Promise<void> {
  const record = records().find((item) => item.offer.serverId === serverId);
  if (!record) return;
  const channel = await openSavedBrowserChannel(
    { ...record, lanOffer: readBrowserLanOffer(record) },
    record,
  );
  try {
    await exchange(channel, { type: "lyre.owner.revoke", credential: record.credential }, 4096);
  } finally {
    channel.close();
  }
}
export async function forgetNativeOwnerHost(
  serverId: string,
  expected?: OwnerPairingIdentity,
): Promise<void> {
  const desktop = getDesktopHost();
  if (expected) {
    // Electron logout is Main-owned; a stale renderer never sends an ID-only forget.
    if (desktop || typeof window === "undefined") return;
    const record = records().find((item) => item.offer.serverId === serverId);
    if (!record || !matchesOwnerPairingIdentity(record, expected)) return;
    // Read the learned LAN address before the record that owns it is forgotten.
    const lanOffer = readBrowserLanOffer(record);
    if (
      !(await forgetBrowserOwnerRecord(serverId, record, () =>
        closeRemotePreviewsForHost(serverId),
      ))
    )
      return;
    const revoke = async () => {
      const channel = await openSavedBrowserChannel({ ...record, lanOffer }, record);
      try {
        await exchange(channel, { type: "lyre.owner.revoke", credential: record.credential }, 4096);
      } finally {
        channel.close();
      }
    };
    await revoke().catch(() => undefined);
    return;
  }
  if (desktop) {
    await desktop.remoteOwner?.forgetHost?.({ serverId }).catch(() => undefined);
    return;
  }
  if (typeof window === "undefined") return;
  await revokeBrowserOwnerSelf(serverId).catch(() => undefined);
  await closeRemotePreviewsForHost(serverId);
  await forgetBrowserOwnerRecord(serverId);
}
const previewCleanup = new Set<(serverId: string) => Promise<void>>();
export async function closeRemotePreviewsForHost(serverId: string): Promise<void> {
  const results = await Promise.allSettled([...previewCleanup].map((cleanup) => cleanup(serverId)));
  if (results.some((result) => result.status === "rejected"))
    throw new Error("PREVIEW_CLOSE_UNAVAILABLE");
}
export function registerRemotePreviewCleanup(
  cleanup: (serverId: string) => Promise<void>,
): () => void {
  if (previewCleanup.size >= 32) throw new Error("PREVIEW_CLOSE_UNAVAILABLE");
  previewCleanup.add(cleanup);
  return () => {
    previewCleanup.delete(cleanup);
  };
}
export async function resolveNativeRemotePreview(
  serverId: string,
  // COMPAT(previewOverlayDirect): the native adapter uses this; a browser is not admitted to
  // the native-origin overlay listener, so the browser path keeps its relay/LAN behavior.
  _options?: { overlayDirect?: boolean },
): Promise<{ offer: PreviewOffer; credential: string; label: string; principalId: string }> {
  const record = await readBrowserOwnerRecord(serverId);
  // Owner-LAN pairs use the native transport, which a browser origin cannot open.
  if ("kind" in record.offer) throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
  // Ask the host for its current offer so a relay-paired browser can prefer the
  // LAN (direct) preview on the same network and fall back to relay when remote.
  const channel = await openSavedBrowserChannel(record);
  try {
    const response = await exchange(
      channel,
      { type: "lyre.owner.preview-offer", credential: record.credential },
      4096,
    );
    return { ...record, offer: pinnedOwnerPreviewOffer(response, record.offer) };
  } finally {
    channel.close();
  }
}

export async function verifyNearbyOwner(
  input: { baseUrl: string; code: string },
  signal?: AbortSignal,
) {
  if (signal?.aborted) throw new Error("OWNER_INVITATION_DENIED");
  const client = getDesktopHost()?.remoteOwner;
  if (!client?.verifyNearby) throw new Error("OWNER_NATIVE_CLIENT_REQUIRED");
  const invitation = await client.verifyNearby(input);
  if (signal?.aborted) throw new Error("OWNER_INVITATION_DENIED");
  return invitation;
}
export async function requestNearbyOwner(input: { baseUrl: string }, signal?: AbortSignal) {
  if (signal?.aborted) throw new Error("OWNER_INVITATION_DENIED");
  const client = getDesktopHost()?.remoteOwner;
  if (!client?.requestNearby) throw new Error("OWNER_NATIVE_CLIENT_REQUIRED");
  await client.requestNearby(input);
  if (signal?.aborted) throw new Error("OWNER_INVITATION_DENIED");
}

/** Desktop networking stays in trusted main; ordinary web pages cannot post to owner LAN. */
export async function requestDirectOwner(input: { baseUrl: string }, signal?: AbortSignal) {
  if (signal?.aborted) throw new Error("PAIRING_REQUEST_CANCELLED");
  const client = getDesktopHost()?.remoteOwner;
  if (!client?.requestDirect) throw new Error("OWNER_NATIVE_CLIENT_REQUIRED");
  await client.requestDirect(input);
  if (signal?.aborted) throw new Error("PAIRING_REQUEST_CANCELLED");
}

/** Browsers keep no nearby scan results; the desktop shell scans in its main process. */
export function forgetNearbyOwnerHosts(): void {}

/** Account route refresh is a phone behavior; browser and desktop keep Repair. */
export async function saveOwnerAccountRelayRoute(
  _relay: RemoteOffer,
  _isCurrent: () => boolean,
): Promise<boolean> {
  return false;
}
