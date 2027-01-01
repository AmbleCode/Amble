import { z } from "zod";
import {
  ReceivedPermissionsSchema,
  RemotePermissionsSchema,
} from "@getpaseo/protocol/remote-access";
import { isSameInvitationGrant } from "@getpaseo/protocol/invitation-permissions";
import { OwnerAccountEnrollmentSchema } from "@getpaseo/protocol/remote-access";
import type { OwnerOverlayOffer, RemoteOffer } from "@getpaseo/protocol/remote-access";
import { DeveloperScopeSchema } from "@getpaseo/protocol/developer-access";
import type { OwnerEnrollmentClient } from "./contracts";
import { getAccountPairingGeneration } from "@/features/account-billing/account/pairing/index";
import { captureAccountSessionScope } from "@/features/account-billing/account/session/index";
import {
  OwnerEnrollmentInvitationSchema,
  type OwnerConnectionOffer,
  type OwnerLanOffer,
} from "@getpaseo/protocol/owner-lan";

export interface EnrollmentRecord {
  accountPaired?: boolean;
  principalId: string;
  label: string;
  credential: string;
  permissions: z.infer<typeof RemotePermissionsSchema>;
  offer: OwnerConnectionOffer;
  relayOffer?: RemoteOffer;
  lanOffer?: OwnerLanOffer;
  overlayOffer?: OwnerOverlayOffer;
}
export function createOwnerEnrollmentClient(deps: {
  request: (
    offer: OwnerConnectionOffer,
    input: unknown,
    maxResponseChars?: number,
  ) => Promise<unknown>;
  checkCapacity: (serverId: string) => Promise<void>;
  save: (record: EnrollmentRecord) => Promise<void>;
  forget: (serverId: string, expected: EnrollmentRecord) => Promise<boolean>;
  closePreviews: (serverId: string) => Promise<void>;
  deviceModel: () => string;
}): OwnerEnrollmentClient {
  let enrolling = false;
  const {
    request: nativeRequest,
    checkCapacity: checkOwnerCapacity,
    save: saveOwnerRecord,
    closePreviews: closeRemotePreviewsForHost,
    deviceModel,
  } = deps;
  return {
    async enrollWithAccount(input) {
      if (enrolling) throw new Error("OWNER_ENROLLMENT_BUSY");
      enrolling = true;
      const scope = captureAccountSessionScope();
      const generation = getAccountPairingGeneration();
      const current = () =>
        scope.isCurrent() &&
        input.isCurrent?.() !== false &&
        generation === getAccountPairingGeneration();
      let issued: EnrollmentRecord | undefined;
      let saveAttempted = false;
      let discarded = false;
      const discard = async () => {
        if (!issued || discarded) return;
        discarded = true;
        try {
          if (saveAttempted) await deps.forget(input.offer.serverId, issued);
        } finally {
          await nativeRequest(input.offer, {
            type: "lyre.owner.revoke",
            credential: issued.credential,
          }).catch(() => undefined);
        }
      };
      try {
        if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
        await checkOwnerCapacity(input.offer.serverId);
        if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
        await closeRemotePreviewsForHost(input.offer.serverId);
        if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
        const result = OwnerAccountEnrollmentSchema.parse(
          await nativeRequest(
            input.offer,
            {
              type: "lyre.owner.account",
              accessToken: input.accessToken,
              deviceModel: deviceModel(),
            },
            65536,
          ),
        );
        issued = {
          accountPaired: true,
          principalId: result.principalId,
          label: result.label,
          credential: result.credential,
          permissions: result.permissions,
          offer: input.offer,
          ...(result.relayOffer ? { relayOffer: result.relayOffer } : {}),
        };
        if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
        if (
          result.relayOffer &&
          (result.relayOffer.serverId !== input.offer.serverId ||
            result.relayOffer.daemonPublicKeyB64 !== input.offer.daemonPublicKeyB64)
        )
          throw new Error("OWNER_ENROLLMENT_HOST_MISMATCH");
        saveAttempted = true;
        await saveOwnerRecord(issued);
        if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
        await closeRemotePreviewsForHost(input.offer.serverId);
        if (!current()) throw new Error("ACCOUNT_AUTH_REQUIRED");
        return {
          serverId: input.offer.serverId,
          label: result.label,
          offer: input.offer,
          relayOffer: result.relayOffer ?? null,
          discard,
        };
      } catch (error) {
        await discard();
        throw error;
      } finally {
        scope.release();
        enrolling = false;
      }
    },
    async enroll(raw) {
      if (enrolling) throw new Error("OWNER_ENROLLMENT_BUSY");
      enrolling = true;
      try {
        const invitation = OwnerEnrollmentInvitationSchema.parse(raw);
        await checkOwnerCapacity(invitation.offer.serverId);
        await closeRemotePreviewsForHost(invitation.offer.serverId);
        const result = z
          .object({
            principalId: z.string().min(1).max(200),
            label: z.string().max(80),
            credential: z.string().min(1).max(128),
            permissions: ReceivedPermissionsSchema,
            developer: DeveloperScopeSchema.optional(),
          })
          .parse(
            await nativeRequest(invitation.offer, {
              type: "lyre.owner.enroll",
              code: invitation.code,
              deviceModel: deviceModel(),
            }),
          );
        // The server derives the grant kind from its own invitation record. A
        // developer code wrapped in an owner invitation must never enroll as
        // an owner, even when the permission sets happen to match.
        if (result.developer) throw new Error("OWNER_PERMISSION_DENIED");
        const { developer: _rejectedScope, ...grant } = result;
        if (!isSameInvitationGrant(grant.permissions, invitation.permissions))
          throw new Error("OWNER_PERMISSION_DENIED");
        await saveOwnerRecord({ ...grant, accountPaired: false, offer: invitation.offer });
        await closeRemotePreviewsForHost(invitation.offer.serverId);
        return {
          serverId: invitation.offer.serverId,
          label: result.label,
          offer: invitation.offer,
        };
      } finally {
        enrolling = false;
      }
    },
  };
}
