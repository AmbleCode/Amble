import { HostDirectoryStatusSchema } from "@getpaseo/protocol/host-directory";
import type { RemoteOffer } from "@getpaseo/protocol/remote-access";
import { getDesktopHost } from "@/desktop/host";
import {
  getAccountAccessToken,
  getAccountBridge,
  getAccountSessionGeneration,
  isAccountSessionCurrent,
} from "@/features/account-billing/account";
import { listSavedOwnerConnections } from "@/features/remote-routes/remote-access/client";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { acceptsAccountKey } from "./saved-computer-key";

/**
 * What account admission presents for this device. The desktop app's main process holds the
 * account session and adds its own token, so the screen has none to pass; elsewhere the live
 * token is required.
 */
export async function accountAdmissionToken(): Promise<string> {
  if (getDesktopHost()?.remoteOwner?.enrollAccount) return "";
  const token = await getAccountAccessToken();
  if (!token) throw new Error("ACCOUNT_AUTH_REQUIRED");
  return token;
}

/**
 * The account's offer for a computer saved here with no pairing on this device, or null when
 * the account can't pair it: signed out, not listed, a different pinned key, or already paired.
 */
export async function findAccountPairing(serverId: string): Promise<RemoteOffer | null> {
  const directory = getAccountBridge()?.directory;
  const host = getHostRuntimeStore()
    .getHosts()
    .find((candidate) => candidate.serverId === serverId);
  if (!directory || !host) return null;
  const generation = getAccountSessionGeneration();
  const status = HostDirectoryStatusSchema.parse(await directory({ action: "refresh" }));
  if (status.phase !== "available" || !status.userId) return null;
  if (!isAccountSessionCurrent(status.userId, generation)) return null;
  const entry = status.entries.find(
    (row) => row.offer.serverId === serverId && Date.parse(row.expiresAt) > Date.now(),
  );
  if (!entry || !acceptsAccountKey(host, entry.offer.daemonPublicKeyB64)) return null;
  const paired = await listSavedOwnerConnections();
  if (paired.some((connection) => connection.serverId === serverId)) return null;
  const { daemonPublicKeyB64, relayEndpoint, relayUseTls } = entry.offer;
  return { serverId, daemonPublicKeyB64, relayEndpoint, relayUseTls };
}

/** Pairs through the account, keeping the saved computer and its other connections. */
export async function pairSavedComputer(offer: RemoteOffer): Promise<void> {
  await getHostRuntimeStore().repairAccountConnection({
    offer,
    accessToken: await accountAdmissionToken(),
  });
}
