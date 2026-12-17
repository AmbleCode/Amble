import type { HostProfile } from "@/types/host-connection";

/**
 * Pins and list order name projects, so they go only to this person's own computers: the one
 * this app runs on, and those that admitted this device through the signed-in account (which a
 * computer does only for the account it is signed in to; signing out removes them). Nothing a
 * computer says about itself counts, and a pairing by invitation is not known to be their own.
 */
export function isOwnComputer(
  serverId: string,
  localServerId: string | null,
  saved: readonly Pick<HostProfile, "serverId" | "accountPaired">[],
): boolean {
  if (serverId === localServerId) return true;
  return saved.some((host) => host.serverId === serverId && host.accountPaired === true);
}
