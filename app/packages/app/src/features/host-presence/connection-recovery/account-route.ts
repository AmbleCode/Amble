import { isNative } from "@/constants/platform";
import {
  isAccountSessionCurrent,
  resolveAccountHostRepairOffer,
} from "@/features/account-billing/account";
import { saveOwnerAccountRelayRoute } from "@/features/remote-routes/remote-access";
import type { HostProfile } from "@/types/host-connection";

/**
 * Take the relay address the signed-in account currently lists for this computer. The
 * directory entry must match the pinned identity, only the address is saved, and the
 * host still admits or refuses the existing credential.
 */
export async function refreshAccountRoute(host: HostProfile): Promise<boolean> {
  // Only the phone store can take a new address; elsewhere the directory is not read.
  if (!isNative) return false;
  const match = await resolveAccountHostRepairOffer(host);
  if (!match) return false;
  return saveOwnerAccountRelayRoute(match.offer, () =>
    isAccountSessionCurrent(match.userId, match.generation),
  );
}
