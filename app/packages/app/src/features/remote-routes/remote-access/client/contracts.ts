import type { RemoteOffer } from "@getpaseo/protocol/remote-access";
import type { OwnerEnrollmentInvitation, OwnerConnectionOffer } from "@getpaseo/protocol/owner-lan";

/** Public pairing identity; account cleanup never receives a saved credential. */
export interface OwnerPairingIdentity {
  principalId: string;
  offer: OwnerConnectionOffer;
  accountPaired?: boolean;
}

export function matchesOwnerPairingIdentity(
  current: OwnerPairingIdentity,
  expected: OwnerPairingIdentity,
): boolean {
  return (
    current.principalId === expected.principalId &&
    current.accountPaired === expected.accountPaired &&
    JSON.stringify(current.offer) === JSON.stringify(expected.offer)
  );
}

export interface OwnerEnrollmentClient {
  enroll(
    invitation: OwnerEnrollmentInvitation,
  ): Promise<{ serverId: string; label: string; offer: OwnerConnectionOffer }>;
  /** Account-login owner admission for the host's bound owner account. */
  enrollWithAccount?(input: {
    offer: OwnerConnectionOffer;
    accessToken: string;
    /** Originating operation's session proof; never serialized to the host. */
    isCurrent?(): boolean;
  }): Promise<{
    serverId: string;
    label: string;
    offer: OwnerConnectionOffer;
    relayOffer: RemoteOffer | null;
    /** Browser/native cleanup for only this operation's issued enrollment. */
    discard?(): Promise<void>;
  }>;
}
