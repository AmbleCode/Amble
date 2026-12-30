import { TEAM_MEMBER_FRAME_PREFIX } from "@getpaseo/protocol/team-member";
import { OWNER_V1_EMIT } from "@getpaseo/protocol/lyre-wire-names";
import { withoutDesktopControl } from "@getpaseo/protocol/desktop-control-compat";
import { Router } from "express";
import { z } from "zod";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import type { SessionAdmission } from "../../../server/websocket-server.js";
import type { RemoteOffer } from "@getpaseo/protocol/remote-access";
import type { OwnerOverlayOffer } from "@getpaseo/protocol/remote-access";
import {
  OwnerAccountEnrollRequestSchema,
  DevicePermissionsSchema,
  DeviceTogglesSchema,
  OwnerLimitedApprovalSchema,
  OwnerManagementRequestSchema,
  OwnerReadySchema,
} from "@getpaseo/protocol/remote-access";
import { RemoteAccess, type PrincipalAdmission } from "./access.js";
import { effectiveToggles } from "../../../server/authorization/index.js";
import type { ReviewerPairing } from "../../pairing/reviewer-pairing/index.js";
import { PairingSnapshot, IdentityProofSession } from "../../pairing/client-identity/index.js";
import { IdentityProofSchema } from "@getpaseo/protocol/client-identity";
import type { OwnerAccountAuthorizer } from "./owner-account.js";
import { readOlderAppPermissions } from "./screen-control-compat.js";
import {
  OwnerPreviewRequestSchema,
  OwnerPreviewResponseSchema,
} from "@getpaseo/protocol/owner-preview";
import type { PreviewOffer } from "@getpaseo/protocol/client-preview";
import { WORKSPACE_SHARE_FRAME_PREFIX } from "@getpaseo/protocol/workspace-share";
export { startOwnerLanListener } from "./owner-lan-listener.js";
export { OwnerLanSettings } from "./owner-lan-settings.js";
export { createOwnerLanRearm, type OwnerLanRearm } from "./owner-lan-rearm.js";
export {
  DEFAULT_OWNER_OVERLAY_PORT,
  allowsOwnerOverlayPeer,
  defaultOverlayNetwork,
  overlayNetworkCandidates,
  ownerOverlayAdapters,
  ownerOverlayOptIn,
  selectedOwnerOverlay,
  type OverlayNetwork,
} from "./overlay-network.js";
export { createOwnerOverlayHost, type OwnerOverlayHost } from "./owner-overlay-host.js";
export { createOwnerOverlayStore } from "./owner-overlay-store.js";
export { openOwnerOverlayDoor } from "./owner-overlay-door.js";
export {
  allowsHostCapability,
  hostCapabilityDenial,
  resolveHostRemoteAccessPolicy,
  type HostCapabilityDenial,
} from "./host-capabilities.js";
export {
  authenticateDirectOwner,
  createDirectPairingRoutes,
  isRemoteDirectPeer,
  requireDirectOwner,
} from "./direct.js";
export { advertiseAmble, asksForAmble, discoveryPacket, AMBLE_SERVICE } from "./lan-discovery.js";

export interface AdmissionSocket {
  /** Host-only promotion after owner/developer authentication and session attachment. */
  acceptSessionMessages?(): void;
  send(data: string): unknown;
  close(code?: number, reason?: string): void;
  on(event: "message" | "close" | "error", listener: (...args: unknown[]) => void): void;
  off?(event: "message" | "close" | "error", listener: (...args: unknown[]) => void): void;
}
/**
 * Bounded admission verdicts the host may surface on the authenticated channel.
 * The client must be able to tell a rate limit or an expired code from a generic
 * refusal, matching the nearby HTTP denials. Anything outside this set still
 * fails closed to `OWNER_ADMISSION_DENIED` rather than leaking an internal
 * message. Every code here has a client-side message.
 */
const ADMISSION_DENIALS = new Set([
  "PAIRING_IDENTITY_DENIED",
  "PAIRING_IDENTITY_REQUIRED",
  "PAIRING_STORAGE_REPAIR_REQUIRED",
  "PAIRING_LIMIT_REACHED",
  "PAIRING_REAPPROVAL_REQUIRED",
  "OWNER_ACCESS_LIMIT",
  "OWNER_ACCOUNT_DENIED",
  "OWNER_PERMISSIONS_DENIED",
  "OWNER_ACCOUNT_TIMEOUT",
  "ACCOUNT_CLIENT_LIMIT",
  "PREVIEW_ACCESS_DENIED",
  "DESKTOP_ACCESS_DENIED",
  "OWNER_INVITATION_DENIED",
  "OWNER_INVITATION_TYPE_MISMATCH",
  "OWNER_PAIRING_RATE_LIMITED",
  "WEB_ACCESS_UNAVAILABLE",
  // Route-level refusal on the overlay reconnect listener; enrollment stays on
  // relay QR/nearby. Surfaced as the bounded code until a dedicated message ships.
  "OWNER_ENROLLMENT_ROUTE_DENIED",
]);
/**
 * Transient refusal: the credential verified, then a host-side fault (store lock, full
 * disk, session attach) stopped admission. Clients retry it; it is never a pairing
 * verdict. Earlier clients treat the new frame as a denial, as they did before it.
 */
export const OWNER_ADMISSION_UNAVAILABLE = "OWNER_ADMISSION_UNAVAILABLE";
/**
 * Explicit verdicts (a denied or revoked credential, a limit, a required action) are final.
 * Those without their own code above keep the one every released client already reads, so
 * only an unexplained fault becomes transient.
 */
const isVerdict = (message: string) => /_(DENIED|REVOKED|LIMIT|REQUIRED)$/.test(message);
export function admissionFailureCode(error: unknown, credentialVerified: boolean): string {
  // Lock contention on the pairing store clears by itself; it is not damaged pairing.
  if ((error as { transientStorage?: unknown } | null)?.transientStorage === true)
    return OWNER_ADMISSION_UNAVAILABLE;
  const message = error instanceof Error ? error.message : "";
  if (ADMISSION_DENIALS.has(message)) return message;
  if (!credentialVerified || isVerdict(message)) return "OWNER_ADMISSION_DENIED";
  return OWNER_ADMISSION_UNAVAILABLE;
}
const ENROLLMENT_OPERATIONS = new Set(["owner.enroll", "owner.link", "owner.account"]);
const ENROLLMENT_ENVELOPES = new Set([
  "lyre.owner.enroll",
  "lyre.owner.account",
  "lyre.owner.link",
]);
export interface OwnerAdmissionOptions {
  allowEnrollment?: boolean;
  /** `undefined` leaves the field out, so the client keeps what it learned. */
  overlayOffer?: () => OwnerOverlayOffer | null | undefined;
}
function refusesEnrollment(options: OwnerAdmissionOptions | undefined, parsed: unknown): boolean {
  if (options?.allowEnrollment !== false || !parsed || typeof parsed !== "object") return false;
  const type = (parsed as { type?: unknown }).type;
  return typeof type === "string" && ENROLLMENT_ENVELOPES.has(type);
}
function refusesEnrollmentOperation(
  options: OwnerAdmissionOptions | undefined,
  operation: unknown,
): boolean {
  return (
    options?.allowEnrollment === false &&
    typeof operation === "string" &&
    ENROLLMENT_OPERATIONS.has(operation)
  );
}
/** Preview account association/restoration are enrollment shapes: they never
 * start on the reconnect-only overlay listener. */
const PREVIEW_ENROLLMENT_ENVELOPES = new Set(["lyre.preview.associate", "lyre.preview.restore"]);
const PREVIEW_ENROLLMENT_OPERATIONS = new Set(["preview.link", "preview.enroll"]);
function refusesPreviewEnrollment(
  options: OwnerAdmissionOptions | undefined,
  parsed: unknown,
): boolean {
  if (options?.allowEnrollment !== false || !parsed || typeof parsed !== "object") return false;
  const value = parsed as { type?: unknown; operation?: unknown };
  if (typeof value.type === "string" && PREVIEW_ENROLLMENT_ENVELOPES.has(value.type)) return true;
  return (
    value.type === "lyre.identity.challenge" &&
    typeof value.operation === "string" &&
    PREVIEW_ENROLLMENT_OPERATIONS.has(value.operation)
  );
}
/**
 * Last-seen is bookkeeping for the paired-devices list. A failed write (full disk, locked
 * store) must not refuse a device whose credential just verified.
 */
function recordLastSeen(access: { markSeen(principalId: string): void }, principalId: string) {
  try {
    access.markSeen(principalId);
  } catch {
    // The next admission retries the write.
  }
}
function ownerReady(
  relayOffer: (() => RemoteOffer | null) | undefined,
  options: OwnerAdmissionOptions | undefined,
) {
  const payload: {
    type: "lyre.owner.ready";
    relayOffer?: RemoteOffer | null;
    overlayOffer?: OwnerOverlayOffer | null;
  } = { type: "lyre.owner.ready" };
  if (relayOffer) payload.relayOffer = relayOffer();
  if (options?.overlayOffer) payload.overlayOffer = options.overlayOffer();
  return OwnerReadySchema.parse(payload);
}
const Envelope = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("lyre.owner.enroll"),
      code: z.string().max(128),
      identity: IdentityProofSchema,
      deviceModel: z.string().trim().min(1).max(80).optional(),
    })
    .strict(),
  z.object({ type: z.literal("lyre.owner.admit"), credential: z.string().max(128) }).strict(),
  z.object({ type: z.literal("lyre.viewer.admit"), credential: z.string().max(128) }).strict(),
  z
    .object({
      type: z.literal("lyre.owner.link"),
      credential: z.string().max(128),
      identity: IdentityProofSchema,
    })
    .strict(),
  // Self-removal: the credential names the caller's own principal, so a client
  // can never target another device. No principalId is accepted from the wire.
  z.object({ type: z.literal("lyre.owner.revoke"), credential: z.string().max(128) }).strict(),
  OwnerAccountEnrollRequestSchema,
  OwnerPreviewRequestSchema,
]);
function ownerPreviewResponse(
  permissions: readonly string[],
  previewOffer?: (options?: { overlayDirect?: boolean }) => PreviewOffer,
  overlayDirect?: boolean,
) {
  if (
    !previewOffer ||
    !permissions.includes("workspace.read") ||
    !permissions.includes("workspace.write")
  )
    throw new Error("PREVIEW_ACCESS_DENIED");
  try {
    return OwnerPreviewResponseSchema.parse({
      type: "lyre.owner.preview-offer",
      offer: previewOffer(overlayDirect === true ? { overlayDirect: true } : undefined),
    });
  } catch {
    return { type: "lyre.owner.preview-unavailable", code: "PREVIEW_ACCESS_UNAVAILABLE" };
  }
}
function parseAdmissionFrame(raw: unknown, managerPeerAdmissionMaxBytes = 10240) {
  if (typeof raw !== "string" || Buffer.byteLength(raw) > 10240) throw new Error("PAIR_REQUIRED");
  const parsed = JSON.parse(raw);
  const managerPeerFrame =
    typeof parsed?.type === "string" && parsed.type.startsWith("lyre.manager-peer.");
  const limit = managerPeerFrame
    ? managerPeerAdmissionMaxBytes
    : parsed?.type === "lyre.owner.manage"
      ? 10240
      : 2048;
  if (Buffer.byteLength(raw) > limit) throw new Error("PAIR_REQUIRED");
  return parsed;
}

function isAdmissionRequest(
  input: z.infer<typeof Envelope>,
): input is Extract<
  z.infer<typeof Envelope>,
  { type: "lyre.owner.admit" | "lyre.owner.preview-offer" }
> {
  return input.type === "lyre.owner.admit" || input.type === "lyre.owner.preview-offer";
}

export class RemoteOwnerAdmission {
  readonly access: RemoteAccess;
  private managerPeerDoor?: {
    admissionMaxBytes: number;
    attach(socket: AdmissionSocket, initial: unknown): void;
  };
  private workspaceShareDoor?: { attach(socket: AdmissionSocket, initial: unknown): void };
  private teamMemberDoor?: { attach(socket: AdmissionSocket, initial: unknown): void };
  private readonly sockets = new Map<AdmissionSocket, string | null>();
  private readonly releases = new Map<AdmissionSocket, () => void>();
  private readonly viewerSockets = new Map<AdmissionSocket, string>();
  private unsubscribePreviewRevocation?: () => void;
  private unsubscribeDesktopAccessRemoval?: () => void;
  private isOlderApp: (principalId: string) => boolean = () => false;

  /** How the host tells that a managing device's app predates `desktop.control`. */
  setOlderAppCheck(check: (principalId: string) => boolean): void {
    this.isOlderApp = check;
  }

  /** A managing app's permission list, read the way that app meant it. */
  private asTheAppMeant<T extends string[] | undefined>(
    managerId: string,
    requested: T,
    targetId?: string,
  ): T | string[] {
    if (!requested || !this.isOlderApp(managerId)) return requested;
    const target = this.access.list().find((item) => item.id === targetId);
    return readOlderAppPermissions(requested, target?.permissions ?? []);
  }
  constructor(
    store: PairingSnapshot,
    private readonly hostId: string,
    onRevoked?: (id: string) => void,
    /** Account-login admission for this host's bound owner account, when configured. */
    private readonly accountOwner?: OwnerAccountAuthorizer | null,
    /**
     * Host-owned concurrent-client reservation for a full owner/developer RPC
     * session. Control-only exchanges (enroll/link/preview-offer) never reserve.
     */
    private readonly reserve?: (principalId: string) => () => void,
    private readonly invitationOffer?: () => RemoteOffer,
    private previewManagement?: {
      list(): Array<{
        id: string;
        label: string;
        target: { workspaceId: string; scriptName: string };
        desktopAccess?: true;
        pairedBy?: string;
        pairedAt?: number;
        lastSeenAt?: number;
      }>;
      revoke(id: string): void;
      authenticate?(credential: string): {
        id: string;
        accountRestored?: true;
        desktopAccess?: true;
      };
      setDesktopAccess?(id: string, enabled: boolean): void;
      onRevocation?(listener: (id: string) => void): () => void;
      onDesktopAccessRemoved?(listener: (id: string) => void): () => void;
    },
    _viewerDesktopAllowed: () => boolean = () => false,
    _reserveViewer?: (principalId: string, accountRestored: boolean) => () => void,
    reviewerPairing?: ReviewerPairing,
  ) {
    this.access = new RemoteAccess(
      store,
      (id) => {
        onRevoked?.(id);
        for (const [socket, principal] of this.sockets)
          if (principal === id) socket.close(4003, "OWNER_ACCESS_REVOKED");
      },
      reviewerPairing,
    );
    this.bindPreviewManagement();
  }

  private bindPreviewManagement(): void {
    this.unsubscribePreviewRevocation?.();
    this.unsubscribeDesktopAccessRemoval?.();
    this.unsubscribePreviewRevocation = this.previewManagement?.onRevocation?.((id) => {
      for (const [socket, principal] of this.viewerSockets)
        if (principal === id) socket.close(4003, "PREVIEW_ACCESS_DENIED");
    });
    this.unsubscribeDesktopAccessRemoval = this.previewManagement?.onDesktopAccessRemoved?.(
      (id) => {
        for (const [socket, principal] of this.viewerSockets)
          if (principal === id) socket.close(4003, "DESKTOP_ACCESS_DENIED");
      },
    );
  }

  /**
   * The preview host is composed after this admission (it needs the owner access store), so
   * bootstrap attaches it here. App-only revocation then closes that device's viewer sockets.
   */
  setPreviewManagement(management: NonNullable<RemoteOwnerAdmission["previewManagement"]>): void {
    this.previewManagement = management;
    this.bindPreviewManagement();
  }

  /** A bootstrap-owned task lane has its own proof and never attaches an Owner Session. */
  setManagerPeerDoor(
    door:
      | { admissionMaxBytes: number; attach(socket: AdmissionSocket, initial: unknown): void }
      | undefined,
  ): void {
    if (
      door &&
      (!Number.isInteger(door.admissionMaxBytes) ||
        door.admissionMaxBytes < 1 ||
        door.admissionMaxBytes > 10240)
    )
      throw new Error("OWNER_ADMISSION_DENIED");
    this.managerPeerDoor = door;
  }
  /**
   * Workspace collaborators prove their own credential and never attach a Session or hold an
   * Owner or app-viewer principal (ADR-0357).
   */
  setWorkspaceShareDoor(door: { attach(socket: AdmissionSocket, initial: unknown): void }) {
    this.workspaceShareDoor = door;
  }
  /** A teammate proves who they are at their own door (ADR-0420); never a Session. */
  setTeamMemberDoor(door: { attach(socket: AdmissionSocket, initial: unknown): void }) {
    this.teamMemberDoor = door;
  }
  /** Hands a collaborator's connection to its door. LAN and relay only, never the overlay. */
  private admitCollaborator(
    socket: AdmissionSocket,
    raw: unknown,
    parsed: { type?: unknown } | null | undefined,
    options: { allowEnrollment?: boolean } | undefined,
    detach: () => void,
  ): boolean {
    const type = parsed?.type;
    if (typeof type !== "string") return false;
    let door: typeof this.workspaceShareDoor;
    if (type.startsWith(WORKSPACE_SHARE_FRAME_PREFIX)) door = this.workspaceShareDoor;
    else if (type.startsWith(TEAM_MEMBER_FRAME_PREFIX)) door = this.teamMemberDoor;
    else return false;
    if (!door || options?.allowEnrollment === false) throw new Error("OWNER_ADMISSION_DENIED");
    detach();
    door.attach(socket, raw);
    return true;
  }
  revokeViewerDesktop() {
    for (const socket of this.viewerSockets.keys()) socket.close(4003, "DESKTOP_ACCESS_DENIED");
  }
  attach<S extends AdmissionSocket>(
    socket: S,
    accept: (admission: SessionAdmission) => Promise<void>,
    fallback: (socket: S, raw: unknown) => void,
    previewOffer?: (options?: { overlayDirect?: boolean }) => PreviewOffer,
    relayOffer?: () => RemoteOffer | null,
    /**
     * `allowEnrollment: false` is the overlay listener's contract: it serves the
     * pinned reconnect path only, so enroll/link/account never start there.
     * `overlayOffer` advertises a learned direct route while its listener is live.
     */
    options?: OwnerAdmissionOptions,
    initialFrame?: unknown,
  ) {
    if (!socket.off || this.sockets.size >= 256) {
      socket.close(4003, "OWNER_ADMISSION_DENIED");
      return;
    }
    this.sockets.set(socket, null);
    const identity = new IdentityProofSession(this.hostId);
    let busy = false;
    let timer = setTimeout(() => socket.close(4003, "PAIR_REQUIRED"), 5000);
    timer.unref();
    socket.on("close", () => {
      clearTimeout(timer);
      this.sockets.delete(socket);
      this.viewerSockets.delete(socket);
      this.release(socket);
    });
    socket.on("error", () => socket.close(4003, "OWNER_CONNECTION_FAILED"));
    const approveManaged = async (input: {
      label: string;
      toggles?: string[];
      permissions?: string[];
    }) => {
      if (!this.invitationOffer) throw new Error("OWNER_ACCOUNT_DENIED");
      const invitationOffer = this.invitationOffer();
      const issued = input.toggles
        ? this.access.approveLimited({ label: input.label, toggles: input.toggles })
        : this.access.approve({
            label: input.label,
            permissions: input.permissions ?? OWNER_PERMISSIONS,
          });
      // The invitation keeps its old shape: the saved record, not the link, carries toggles.
      // COMPAT(desktopControl): the link is read by the new device, which may be older and reject
      // a name it does not know. The stored record, not the link, carries the grant.
      const { code } = issued;
      const { permissions } = withoutDesktopControl({ permissions: issued.permissions });
      await socket.send(
        JSON.stringify({
          type: "lyre.owner.managed",
          action: "approve",
          invitation: {
            kind: OWNER_V1_EMIT,
            code,
            permissions,
            offer: invitationOffer,
          },
        }),
      );
    };
    const manage = async (input: z.infer<typeof OwnerManagementRequestSchema>) => {
      const manager = this.access.requireAccountManager(input.credential);
      // Handing out or editing a device's permissions is its own authority. A device that
      // only manages connections or settings must not grant or reduce another device's access.
      const requirePermissionManagement = () => {
        if (!manager.permissions.includes("permissions.manage"))
          throw new Error("OWNER_PERMISSIONS_DENIED");
      };
      if (input.action === "list") {
        await socket.send(
          JSON.stringify({
            type: "lyre.owner.managed",
            action: "list",
            serverId: this.hostId,
            principals: this.access.list().map(({ id, label, permissions, ...principal }) => {
              const { projectIds, toggles, pairedBy, pairedAt, lastSeenAt } = principal;
              const item: {
                id: string;
                label: string;
                projectIds?: string[];
                self?: boolean;
                toggles?: string[];
                permissions?: string[];
                connectedAccounts?: boolean;
                pairedBy?: string;
                pairedAt?: number;
                lastSeenAt?: number;
              } = { id, label };
              // An app that does not know limited devices must not read one as Full Access.
              if (toggles && !input.includeToggles) item.label = `${label} (limited)`;
              if (projectIds) item.projectIds = projectIds;
              if (id === manager.principalId) item.self = true;
              if (input.includeToggles && toggles) item.toggles = toggles;
              // The list reports effective permissions (none for a Viewer, the open toggles
              // for a limited device) whenever an app asks, so it can edit every record
              // truthfully instead of mistaking a restricted device for Full Access.
              if (input.includePermissions) item.permissions = permissions;
              if (input.includeConnectedAccounts)
                item.connectedAccounts = this.access.allowsConnectedAccounts(id);
              if (input.includePairingFacts) {
                item.pairedBy = pairedBy;
                item.pairedAt = pairedAt;
                item.lastSeenAt = lastSeenAt;
              }
              return item;
            }),
            users:
              this.previewManagement
                ?.list()
                .map(({ id, label, target, desktopAccess, pairedBy, pairedAt, lastSeenAt }) => {
                  const item: {
                    id: string;
                    label: string;
                    workspaceId: string;
                    scriptName: string;
                    desktopAccess: boolean;
                    pairedBy?: string;
                    pairedAt?: number;
                    lastSeenAt?: number;
                  } = {
                    id,
                    label,
                    workspaceId: target.workspaceId,
                    scriptName: target.scriptName,
                    desktopAccess: desktopAccess === true,
                  };
                  if (input.includePairingFacts) {
                    item.pairedBy = pairedBy;
                    item.pairedAt = pairedAt;
                    item.lastSeenAt = lastSeenAt;
                  }
                  return item;
                }) ?? [],
          }),
        );
      } else if (input.action === "desktop-access") {
        if (input.enabled) throw new Error("DESKTOP_ACCESS_DENIED");
        if (!this.previewManagement?.setDesktopAccess) throw new Error("OWNER_ACCOUNT_DENIED");
        this.previewManagement.setDesktopAccess(input.principalId, input.enabled);
        await socket.send(
          JSON.stringify({ type: "lyre.owner.managed", action: "desktop-access", ok: true }),
        );
      } else if (input.action === "set-toggles") {
        requirePermissionManagement();
        this.access.setToggles(input.principalId, input.toggles);
        await socket.send(
          JSON.stringify({ type: "lyre.owner.managed", action: "set-toggles", ok: true }),
        );
      } else if (input.action === "set-permissions") {
        requirePermissionManagement();
        // A device cannot take device management away from itself: nobody could give it back
        // from there.
        if (
          input.principalId === manager.principalId &&
          (!input.permissions.includes("access.manage") ||
            !input.permissions.includes("permissions.manage"))
        )
          throw new Error("OWNER_ACCOUNT_DENIED");
        this.access.setPermissions(
          input.principalId,
          this.asTheAppMeant(manager.principalId, input.permissions, input.principalId),
          input.connectedAccounts,
        );
        await socket.send(
          JSON.stringify({ type: "lyre.owner.managed", action: "set-permissions", ok: true }),
        );
      } else if (input.action === "permissions") {
        // The owner set this host can grant a new device. Only advertised to apps that
        // know `deviceInvitationPermissions`; an older app never asks.
        await socket.send(
          JSON.stringify({
            type: "lyre.owner.managed",
            action: "permissions",
            permissions: [...OWNER_PERMISSIONS],
          }),
        );
      } else if (input.action === "approve") {
        requirePermissionManagement();
        const permissions = this.asTheAppMeant(manager.principalId, input.permissions);
        await approveManaged({ ...input, permissions });
      } else {
        if (input.kind === "owner" && input.principalId === manager.principalId)
          throw new Error("OWNER_ACCOUNT_DENIED");
        if (input.kind === "user") {
          if (!this.previewManagement) throw new Error("OWNER_ACCOUNT_DENIED");
          this.previewManagement.revoke(input.principalId);
        } else this.access.revoke(input.principalId);
        await socket.send(
          JSON.stringify({ type: "lyre.owner.managed", action: "revoke", ok: true }),
        );
      }
    };
    const authenticateManager = async (parsed: unknown) => {
      // Authenticate the owner credential and bound account before parsing
      // or dispatching a management action, including future additions.
      // ADR-0121: a Full Access owner credential is sufficient. An account is optional,
      // so any accessToken a signed-in client sends is ignored, never verified.
      const credentials = z
        .object({ credential: z.string().min(1).max(128) })
        .passthrough()
        .parse(parsed);
      this.access.requireAccountManager(credentials.credential);
      return this.sockets.has(socket);
    };
    const enrollAccount = async (input: z.infer<typeof OwnerAccountEnrollRequestSchema>) => {
      if (!this.accountOwner) throw new Error("OWNER_ACCOUNT_DENIED");
      // Account resolution is a fixed-service round trip: extend the challenge
      // window and cancel the request when the socket goes away.
      clearTimeout(timer);
      timer = setTimeout(() => socket.close(4003, "OWNER_ACCOUNT_TIMEOUT"), 15000);
      timer.unref();
      const controller = new AbortController();
      const abort = () => controller.abort();
      socket.on("close", abort);
      try {
        const proof = identity.consume("owner.account", input.accessToken, input.identity);
        const account = await this.accountOwner(input.accessToken, controller.signal);
        const enrollment = this.access.enrollAccountOwner(proof, account, input.deviceModel);
        await socket.send(
          JSON.stringify({
            ...enrollment,
            relayOffer: relayOffer ? relayOffer() : null,
          }),
        );
      } finally {
        socket.off?.("close", abort);
        controller.abort();
      }
    };
    const challenge = async (parsed: { operation: unknown }) => {
      if (refusesEnrollmentOperation(options, parsed.operation)) {
        socket.close(4003, "OWNER_ENROLLMENT_ROUTE_DENIED");
        return;
      }
      await socket.send(JSON.stringify(identity.issue(parsed, "owner")));
      if (!this.sockets.has(socket)) return;
      busy = false;
      clearTimeout(timer);
      timer = setTimeout(() => socket.close(4003, "PAIRING_IDENTITY_DENIED"), 5000);
      timer.unref();
      return;
    };
    const handleControl = async (input: z.infer<typeof Envelope>) => {
      if (input.type === "lyre.owner.enroll") {
        await socket.send(
          JSON.stringify(
            this.access.enroll(
              input.code,
              identity.consume("owner.enroll", input.code, input.identity),
              input.deviceModel,
            ),
          ),
        );
        // The relay send completes before the receiving client acknowledges delivery.
        // Let the client close after saving its credential; bound abandoned exchanges.
        if (!this.sockets.has(socket)) return;
        clearTimeout(timer);
        timer = setTimeout(() => socket.close(1000), 30000);
        timer.unref();
        return;
      }
      if (input.type === "lyre.owner.account") {
        await enrollAccount(input);
        if (!this.sockets.has(socket)) return;
        clearTimeout(timer);
        timer = setTimeout(() => socket.close(1000), 30000);
        timer.unref();
        return;
      }
      if (input.type === "lyre.owner.link") {
        const proof = identity.consume("owner.link", input.credential, input.identity);
        await socket.send(JSON.stringify(this.access.link(input.credential, proof)));
        if (!this.sockets.has(socket)) return;
        clearTimeout(timer);
        timer = setTimeout(() => socket.close(1000), 5000);
        timer.unref();
        return;
      }
      if (input.type === "lyre.owner.revoke") {
        // A device removing itself from this host revokes exactly the principal
        // its own credential authenticates. The host's paired list is derived
        // from the same store, so it loses the entry with no extra bookkeeping.
        const admission = this.access.authenticate(input.credential);
        this.access.revoke(admission.principalId);
        await socket.send(JSON.stringify({ type: "lyre.owner.revoked" }));
        if (!this.sockets.has(socket)) return;
        clearTimeout(timer);
        timer = setTimeout(() => socket.close(1000), 1000);
        timer.unref();
        return;
      }
      if (input.type === "lyre.viewer.admit") {
        // Keep the legacy message parseable, but never promote app-only access.
        throw new Error("DESKTOP_ACCESS_DENIED");
      }
    };
    let credentialVerified = false;
    const first = (raw: unknown) => {
      if (busy) {
        socket.close(4003, "OWNER_ADMISSION_DENIED");
        return;
      }
      busy = true;
      void (async () => {
        const parsed = parseAdmissionFrame(raw, this.managerPeerDoor?.admissionMaxBytes);
        if (typeof parsed?.type === "string" && parsed.type.startsWith("lyre.manager-peer.")) {
          socket.off!("message", first);
          this.sockets.delete(socket);
          clearTimeout(timer);
          if (!this.managerPeerDoor) {
            await socket.send(
              JSON.stringify({
                type: "lyre.manager-peer.denied",
                code: "MANAGER_PEER_UNAVAILABLE",
              }),
            );
            socket.close(4003, "MANAGER_PEER_UNAVAILABLE");
          } else this.managerPeerDoor.attach(socket, raw);
          return;
        }
        const detach = () => {
          socket.off!("message", first);
          this.sockets.delete(socket);
          clearTimeout(timer);
        };
        if (this.admitCollaborator(socket, raw, parsed, options, detach)) return;
        if (parsed?.type === "lyre.identity.challenge" && parsed?.operation?.startsWith("owner.")) {
          await challenge(parsed);
          return;
        }
        if (
          ![
            "lyre.owner.enroll",
            "lyre.owner.account",
            "lyre.owner.admit",
            "lyre.viewer.admit",
            "lyre.owner.preview-offer",
            "lyre.owner.link",
            "lyre.owner.revoke",
            "lyre.owner.manage",
          ].includes(parsed?.type)
        ) {
          // Preview account enrollment is refused here; the relay/LAN attach
          // paths forward it to the preview owner instead.
          if (refusesPreviewEnrollment(options, parsed))
            throw new Error("OWNER_ENROLLMENT_ROUTE_DENIED");
          socket.off!("message", first);
          this.sockets.delete(socket);
          clearTimeout(timer);
          fallback(socket, raw);
          return;
        }
        // Enrollment shapes are refused before parsing: the overlay listener is a
        // reconnect surface, so enroll/link/account never reach their handlers.
        if (refusesEnrollment(options, parsed)) {
          throw new Error("OWNER_ENROLLMENT_ROUTE_DENIED");
        }
        if (parsed?.type === "lyre.owner.manage") {
          if (!(await authenticateManager(parsed))) return;
        }
        const input =
          parsed?.type === "lyre.owner.manage"
            ? OwnerManagementRequestSchema.parse(parsed)
            : Envelope.parse(parsed);
        if (input.type === "lyre.owner.manage") {
          await manage(input);
          if (!this.sockets.has(socket)) return;
          clearTimeout(timer);
          timer = setTimeout(() => socket.close(1000), 1000);
          timer.unref();
          return;
        }
        if (!isAdmissionRequest(input)) {
          await handleControl(input);
          return;
        }
        const admission = this.access.authenticate(input.credential);
        this.sockets.set(socket, admission.principalId);
        if (input.type === "lyre.owner.preview-offer") {
          const response = ownerPreviewResponse(
            admission.permissions,
            previewOffer,
            input.overlayDirect,
          );
          this.access.requirePrincipal(admission.principalId);
          clearTimeout(timer);
          timer = setTimeout(() => socket.close(1000), 30000);
          timer.unref();
          await socket.send(JSON.stringify(response));
          return;
        }
        // No renderer RPC is released until the existing session owner is attached,
        // and capacity is acquired only for that full session, not control exchanges.
        credentialVerified = true;
        this.reserveAt(socket, admission.principalId);
        socket.off!("message", first);
        await accept(this.sessionAdmission(admission));
        this.access.requirePrincipal(admission.principalId);
        socket.acceptSessionMessages?.();
        recordLastSeen(this.access, admission.principalId);
        await socket.send(JSON.stringify(ownerReady(relayOffer, options)));
        clearTimeout(timer);
      })().catch((error: unknown) => {
        const code = admissionFailureCode(error, credentialVerified);
        void Promise.resolve(socket.send(JSON.stringify({ type: "lyre.identity.denied", code })))
          .finally(() => socket.close(4003, code))
          .catch(() => undefined);
      });
    };
    socket.on("message", first);
    if (initialFrame !== undefined) first(initialFrame);
  }
  /** A limited device enters with no host permission; its toggles are read for each message. */
  private sessionAdmission(admission: PrincipalAdmission): SessionAdmission {
    if (!admission.toggles) return admission;
    const { principalId } = admission;
    return {
      principalId,
      permissions: [],
      isRemote: true,
      deviceToggles: () => {
        try {
          const current = this.access.requirePrincipal(principalId);
          // The owner may change this record while the device stays connected. A record
          // that was upgraded to a full Owner grant returns null so the session falls
          // back to the permission set updated by updatePrincipalPermissions(); a Viewer
          // without toggles stays empty.
          if (current.toggles) return effectiveToggles(current.toggles);
          return current.viewer ? effectiveToggles([]) : null;
        } catch {
          return effectiveToggles([]);
        }
      },
    };
  }
  /** Acquire the host-owned slot for one full session; a refusal propagates to the caller. */
  private reserveAt(socket: AdmissionSocket, principalId: string) {
    if (!this.reserve) return;
    this.releases.set(socket, this.reserve(principalId));
  }
  /** Idempotent release of one socket's reservation; accounting failure never strands it. */
  private release(socket: AdmissionSocket) {
    const release = this.releases.get(socket);
    if (!release) return;
    this.releases.delete(socket);
    try {
      release();
    } catch {
      // A failed release under-counts capacity, which fails closed for future admissions.
    }
  }
  close() {
    this.unsubscribePreviewRevocation?.();
    this.unsubscribeDesktopAccessRemoval?.();
    for (const socket of this.sockets.keys()) socket.close(1001);
    this.sockets.clear();
    // Deleting the current entry during Map iteration is safe and terminates.
    for (const socket of this.releases.keys()) this.release(socket);
  }
}
export { DirectPairingRequests } from "./direct-requests.js";
export function createRemoteOwnerRoutes(
  access: RemoteAccess,
  offer: () => RemoteOffer,
  // Positional slot kept for call-site compatibility; the Developer role is not ported.
  _developerProjects?: undefined,
  pairingRequests?: () => Array<{ id: string; code: string; expiresAt: number }>,
  lan?: {
    state(): unknown;
    save(input: unknown): Promise<unknown>;
    pin(): unknown;
    prepareNearby?(): Promise<unknown>;
    nearbyState?(input: unknown): { requested: boolean };
  },
  pairingNotices?: () => Array<{ id: string; expiresAt: number }>,
  overlay?: { save(input: unknown): Promise<unknown> },
  invitationOffer?: () => RemoteOffer,
) {
  const router = Router();
  router.use(
    ["/lan", "/lan-pin", "/nearby-code", "/nearby-state", "/overlay"],
    (req, res, next) => {
      if (req.socket.remoteAddress !== undefined) {
        res.status(403).json({ code: "OWNER_LOCAL_APPROVAL_REQUIRED" });
        return;
      }
      next();
    },
  );
  router.get("/lan", (_req, res) => {
    if (!lan) {
      res.status(503).json({ code: "OWNER_LAN_UNAVAILABLE" });
      return;
    }
    res.json(lan.state());
  });
  router.post("/lan", (req, res) => {
    void (async () => {
      try {
        if (!lan) throw new Error();
        res.json(await lan.save(req.body));
      } catch {
        res.status(403).json({ code: "OWNER_LAN_DENIED" });
      }
    })();
  });
  router.post("/overlay", (req, res) => {
    void (async () => {
      try {
        if (!overlay) throw new Error();
        res.json(await overlay.save(req.body));
      } catch {
        res.status(403).json({ code: "OWNER_OVERLAY_DENIED" });
      }
    })();
  });
  router.get("/lan-pin", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      if (!lan) throw new Error();
      res.json(lan.pin());
    } catch {
      res.status(503).json({ code: "OWNER_LAN_UNAVAILABLE" });
    }
  });
  router.post("/nearby-state", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    try {
      if (!lan?.nearbyState) throw new Error("OWNER_LAN_UNAVAILABLE");
      res.json(lan.nearbyState(req.body));
    } catch {
      res.status(403).json({ code: "OWNER_INVITATION_DENIED" });
    }
  });
  router.post("/nearby-code", (_req, res) => {
    res.setHeader("Cache-Control", "no-store");
    void (async () => {
      try {
        if (!lan?.prepareNearby) throw new Error("OWNER_LAN_UNAVAILABLE");
        res.json(await lan.prepareNearby());
      } catch {
        res.status(403).json({ code: "OWNER_INVITATION_DENIED" });
      }
    })();
  });
  // Notice-only drain: code issuance remains a separate trusted /nearby-code operation.
  router.post("/direct-notices", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (req.socket.remoteAddress !== undefined) {
      res.status(403).json({ code: "PREVIEW_LOCAL_OWNER_REQUIRED" });
      return;
    }
    try {
      res.json({ requests: pairingNotices?.() ?? [] });
    } catch {
      res.status(503).json({ code: "OWNER_INVITATION_DENIED" });
    }
  });
  router.post("/direct-requests", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    if (req.socket.remoteAddress !== undefined) {
      res.status(403).json({ code: "PREVIEW_LOCAL_OWNER_REQUIRED" });
      return;
    }
    try {
      res.json({ requests: pairingRequests?.() ?? [] });
    } catch {
      res.status(503).json({ code: "OWNER_INVITATION_DENIED" });
    }
  });
  router.get("/", (_req, res) =>
    res.json({
      serverId: offer().serverId,
      principals: access.list().map((principal) =>
        Object.assign(principal, {
          connectedAccounts: access.allowsConnectedAccounts(principal.id),
        }),
      ),
      permissions: OWNER_PERMISSIONS,
    }),
  );
  router.post("/approve", (req, res) => {
    try {
      const limited = OwnerLimitedApprovalSchema.safeParse(req.body);
      const input = limited.success ? null : access.validateOwnerApproval(req.body);
      const currentOffer = (invitationOffer ?? offer)();
      const { code, permissions } = input
        ? access.approve(input)
        : access.approveLimited(limited.data!);
      res.json({
        kind: OWNER_V1_EMIT,
        code,
        // COMPAT(desktopControl): see the managed invitation above.
        permissions: withoutDesktopControl({ permissions }).permissions,
        offer: currentOffer,
      });
    } catch (error) {
      if (error instanceof Error && error.message === "WEB_ACCESS_UNAVAILABLE") {
        res.status(409).json({ code: "WEB_ACCESS_UNAVAILABLE" });
        return;
      }
      res.status(403).json({ code: "OWNER_APPROVAL_DENIED" });
    }
  });
  // Host-local owner route. It trusts the wire `principalId` and is safe only because
  // this router binds to the loopback/local-IPC listener, which is never exposed off the
  // machine. Remote callers must use the strict credential-only `lyre.owner.revoke`
  // websocket envelope (see the schema and handler above), which derives the principal
  // from the credential instead of accepting one from the request.
  // Same host-local trust as /revoke: change what one limited device may do.
  router.post("/toggles", (req, res) => {
    try {
      const input = z
        .object({ principalId: z.string().max(128), toggles: DeviceTogglesSchema })
        .strict()
        .parse(req.body);
      access.setToggles(input.principalId, input.toggles);
      res.json({ ok: true });
    } catch {
      res.status(403).json({ code: "OWNER_APPROVAL_DENIED" });
    }
  });
  // Same host-local trust as /revoke: change what one paired Owner device may do.
  router.post("/permissions", (req, res) => {
    try {
      const input = z
        .object({
          principalId: z.string().max(128),
          permissions: DevicePermissionsSchema,
          connectedAccounts: z.boolean().optional(),
        })
        .strict()
        .parse(req.body);
      access.setPermissions(input.principalId, input.permissions, input.connectedAccounts);
      res.json({ ok: true });
    } catch {
      res.status(403).json({ code: "OWNER_APPROVAL_DENIED" });
    }
  });
  router.post("/revoke", (req, res) => {
    try {
      access.revoke(
        z
          .object({ principalId: z.string().max(128) })
          .strict()
          .parse(req.body).principalId,
      );
      res.json({ ok: true });
    } catch {
      res.status(403).json({ code: "OWNER_REVOCATION_DENIED" });
    }
  });
  // Host-local owner route with the same loopback/local-IPC trust as /revoke: the
  // owner explicitly opts one paired device into waking this host. Default off;
  // `ok: false` means the principal is unknown.
  router.post("/wake", (req, res) => {
    try {
      const input = z
        .object({ principalId: z.string().max(128), enabled: z.boolean() })
        .strict()
        .parse(req.body);
      res.json({ ok: access.setWakeEnabled(input.principalId, input.enabled) });
    } catch {
      res.status(403).json({ code: "OWNER_WAKE_SETTING_DENIED" });
    }
  });
  return router;
}

/** Public, non-secret metadata used to turn a six-digit code into an invitation. */
export { attachOwnerLanChannel } from "./owner-lan-transport.js";
export function createRemoteOwnerOfferRoute(offer: () => RemoteOffer) {
  return (_req: unknown, res: { json: (body: unknown) => void }) => {
    const current = offer();
    // Keep this endpoint an explicit public projection. The callback is owned
    // by the daemon bootstrap, so do not serialize future fields accidentally
    // if its internal offer grows to include enrollment or credentials.
    res.json({
      offer: {
        serverId: current.serverId,
        daemonPublicKeyB64: current.daemonPublicKeyB64,
        relayEndpoint: current.relayEndpoint,
        relayUseTls: current.relayUseTls,
      },
      permissions: OWNER_PERMISSIONS,
    });
  };
}

export { startDesktopOwnerIpcListener, stopDesktopOwnerIpcListener } from "./desktop-owner-ipc.js";
