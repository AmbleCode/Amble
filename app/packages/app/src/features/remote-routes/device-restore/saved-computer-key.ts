import type { HostProfile } from "@/types/host-connection";

/**
 * Whether the account's entry may pair this device with a computer it already saved.
 *
 * A saved relay route pins the computer's key, and only that key is accepted. A computer reached
 * only over SSH or a direct connection has no pinned key, so the account's directory is
 * trusted exactly as it is when adding a new computer from it. A profile already marked as
 * account-paired must keep its pin.
 */
export function acceptsAccountKey(
  host: Pick<HostProfile, "accountPaired" | "connections">,
  daemonPublicKeyB64: string,
): boolean {
  const pinned = host.connections.flatMap((connection) =>
    connection.type === "relay" ? [connection.daemonPublicKeyB64] : [],
  );
  if (pinned.length > 0) return pinned.includes(daemonPublicKeyB64);
  return !host.accountPaired;
}
