import { OWNER_LAN_ENROLLMENT_EMIT, OWNER_NEARBY_EMIT } from "@getpaseo/protocol/lyre-wire-names";
import { randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import { createNearbyVerifier, startNearbyServer } from "@getpaseo/relay/nearby-pairing";
import { OwnerLanOfferSchema, type OwnerLanOffer } from "@getpaseo/protocol/owner-lan";
import {
  ownerNearbyContext,
  OwnerNearbyProofSchema,
  OwnerNearbyRequestNoticeSchema,
  type OwnerNearbyState,
} from "@getpaseo/protocol/owner-nearby";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import type { RemoteAccess } from "./access.js";

type Prepared = Awaited<ReturnType<typeof createNearbyVerifier>> & {
  offer: OwnerLanOffer;
  code: string;
  permissions: string[];
  context: string;
  expires: number;
  requested: boolean;
  requests: NonNullable<OwnerNearbyState["requests"]>;
};
interface Issuance {
  code: string;
  discarded: boolean;
}
/** One locally approved code; no discovery request may create an invitation. */
export class NearbyOwnerPairing {
  private prepared: Prepared | null = null;
  private issuance: Issuance | null = null;
  private revision = 0;
  private pending = 0;
  private requestAttempts = 0;
  private requestResetAt = 0;
  private sessions = new Map<
    string,
    {
      prepared: Prepared;
      expires: number;
      finish: Awaited<ReturnType<typeof startNearbyServer>>["finish"];
    }
  >();
  constructor(private readonly access: RemoteAccess) {}
  async prepare(rawOffer: OwnerLanOffer) {
    const offer = OwnerLanOfferSchema.parse(rawOffer);
    // Reuse the active invitation when it still matches this offer. Two trusted
    // host paths present Nearby codes (the desktop notifier and the in-app panel),
    // and each may call this while a code is already on screen. Issuing a fresh
    // code on every call retired the SRP verifier for the displayed code while its
    // RemoteAccess invitation stayed active, so the host refused a code it had just
    // generated. A code is replaced only once it is gone or scoped to another host.
    const current = this.prepared;
    if (
      current &&
      current.expires > Date.now() &&
      this.access.isOwnerInvitationActive(current.code) &&
      JSON.stringify(current.offer) === JSON.stringify(offer)
    )
      return {
        code: current.code,
        permissions: [...current.permissions],
        offer: current.offer,
        kind: OWNER_LAN_ENROLLMENT_EMIT,
      };
    // Retire both the displayed code and any issuance still awaiting a verifier
    // before approving a replacement through the shared enrollment owner.
    this.close();
    const revision = this.revision;
    // No host-typed name exists on this path, so the client-reported device
    // name labels the principal.
    const issued = this.access.approve({ permissions: [...OWNER_PERMISSIONS] });
    const issuance: Issuance = { code: issued.code, discarded: false };
    this.issuance = issuance;
    try {
      const context = ownerNearbyContext(offer, issued.permissions);
      const verifier = await createNearbyVerifier(context, issued.code);
      if (revision !== this.revision) throw new Error("OWNER_INVITATION_DENIED");
      this.prepared = {
        ...verifier,
        offer,
        code: issued.code,
        permissions: [...issued.permissions],
        context,
        expires: Date.now() + 300_000,
        requested: false,
        requests: [],
      };
      return { ...issued, offer, kind: OWNER_LAN_ENROLLMENT_EMIT };
    } catch (error) {
      this.discard(issuance);
      throw error;
    }
  }
  private discard(issuance: Issuance) {
    // A stale preparation must not delete a successor that happened to reuse
    // the same six digits. Retain failed cleanup for a subsequent close retry.
    if (!issuance.discarded) {
      this.access.discardInvitation(issuance.code);
      issuance.discarded = true;
    }
    if (this.issuance === issuance) this.issuance = null;
  }
  private requireCurrent(prepared = this.prepared): Prepared {
    if (
      !prepared ||
      prepared !== this.prepared ||
      prepared.expires <= Date.now() ||
      !this.access.isOwnerInvitationActive(prepared.code)
    )
      throw new Error("OWNER_INVITATION_DENIED");
    return prepared;
  }
  request(details?: unknown) {
    if (Date.now() >= this.requestResetAt) {
      this.requestAttempts = 0;
      this.requestResetAt = Date.now() + 60_000;
    }
    if (++this.requestAttempts > 3) throw new Error("OWNER_PAIRING_RATE_LIMITED");
    const prepared = this.requireCurrent();
    const notice = OwnerNearbyRequestNoticeSchema.parse({
      ...(details as object),
      id: randomUUID(),
    });
    prepared.requested = true;
    prepared.requests = [...prepared.requests.slice(-2), notice];
    return { requested: true as const };
  }
  state(raw: unknown): OwnerNearbyState {
    const { code } = z
      .object({ code: z.string().regex(/^\d{6}$/) })
      .strict()
      .parse(raw);
    const prepared = this.prepared;
    const requested =
      !!prepared &&
      prepared.code === code &&
      prepared.expires > Date.now() &&
      this.access.isOwnerInvitationActive(code) &&
      prepared.requested;
    return {
      requested,
      ...(requested && prepared?.requests.length ? { requests: prepared.requests } : {}),
    };
  }
  async begin() {
    // A request for a code that is absent, expired or already replaced has
    // nothing to guess against, so it must not consume the shared owner-wide
    // attempt budget. Counting those retries let a stale displayed code lock
    // out the freshly issued one for the rest of the rate-limit window.
    const prepared = this.requireCurrent();
    this.access.reserveCodeAttempt();
    for (const [id, session] of this.sessions)
      if (session.expires <= Date.now()) this.sessions.delete(id);
    if (this.pending + this.sessions.size >= 5) throw new Error("OWNER_PAIRING_RATE_LIMITED");
    this.pending++;
    try {
      const server = await startNearbyServer(prepared.context, prepared);
      this.requireCurrent(prepared);
      const session = randomBytes(16).toString("hex");
      this.sessions.set(session, { prepared, finish: server.finish, expires: Date.now() + 30_000 });
      return {
        kind: OWNER_NEARBY_EMIT,
        session,
        salt: server.salt,
        B: server.B,
        offer: prepared.offer,
        permissions: [...prepared.permissions],
      };
    } finally {
      this.pending--;
    }
  }
  async finish(raw: unknown) {
    const proof = OwnerNearbyProofSchema.parse(raw);
    const session = this.sessions.get(proof.session);
    // Consume before async work, including failed proofs and duplicate requests.
    this.sessions.delete(proof.session);
    if (!session || session.expires <= Date.now()) throw new Error("OWNER_INVITATION_DENIED");
    this.requireCurrent(session.prepared);
    const M2 = await session.finish(proof.A, proof.M1);
    this.requireCurrent(session.prepared);
    return { M2 };
  }
  close() {
    this.revision++;
    this.prepared = null;
    this.sessions.clear();
    if (this.issuance) this.discard(this.issuance);
  }
}
