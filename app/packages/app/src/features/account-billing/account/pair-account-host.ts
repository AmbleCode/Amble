import type { HostDirectoryStatus } from "@getpaseo/protocol/host-directory";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { getAccountAccessToken } from "./runtime";
import { captureAccountSessionScope } from "./session/index";

export type HostDirectoryOffer = HostDirectoryStatus["entries"][number]["offer"];

/**
 * Admit one account computer on this device through the existing owner
 * enrollment. Electron supplies its own bearer in Main; native and browser
 * present the live account bearer. An empty value is refused by the host.
 *
 * Used by the app-wide watcher and by the explicit Pair action, so both go
 * through the same admission path.
 */
export async function pairAccountHostOffer(offer: HostDirectoryOffer): Promise<void> {
  const scope = captureAccountSessionScope();
  try {
    const accessToken = (await getAccountAccessToken().catch(() => null)) ?? "";
    if (!scope.isCurrent()) throw new Error("ACCOUNT_AUTH_REQUIRED");
    await getHostRuntimeStore().enrollAccountHost({
      offer: {
        serverId: offer.serverId,
        daemonPublicKeyB64: offer.daemonPublicKeyB64,
        relayEndpoint: offer.relayEndpoint,
        relayUseTls: offer.relayUseTls,
      },
      accessToken,
      isCurrent: scope.isCurrent,
      hostname: offer.hostname,
      platform: offer.platform,
    });
    if (!scope.isCurrent()) throw new Error("ACCOUNT_AUTH_REQUIRED");
  } finally {
    scope.release();
  }
}
