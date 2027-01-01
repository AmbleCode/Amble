import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";
import {
  OWNER_BROWSER_LAN_PROOF_WINDOW_MS,
  ownerBrowserLanProofMessage,
} from "@getpaseo/protocol/owner-lan";
import { OwnerApprovalSchema } from "@getpaseo/protocol/remote-access";
import {
  OWNER_PERMISSIONS,
  isDaemonPermission,
  type DaemonPermission,
} from "../../../server/authorization/index.js";
import type { HostRemoteAccess } from "@getpaseo/protocol/messages";
import {
  checkedToggles,
  effectiveToggles,
  togglesPermissions,
} from "../../../server/authorization/device-toggles.js";

import {
  PairingSnapshot,
  identityKey,
  type VerifiedIdentity,
  type Principal,
  pairingComputerLabel,
  isSwept,
} from "../../pairing/client-identity/index.js";
import {
  convertStoredDevelopers,
  isDeveloperRecord,
  viewerFromDeveloper,
  VIEWER_STORED_PERMISSIONS,
} from "./viewer-conversion.js";
import { invitationPermissions } from "@getpaseo/protocol/invitation-permissions";
import { assertVerifiedOwnerAccount, type VerifiedOwnerAccount } from "./owner-account.js";
import {
  isReviewerPrincipal,
  reviewerCodePrefixOf,
  type ReviewerPairing,
} from "../../pairing/reviewer-pairing/index.js";
const digest = (secret: string) => createHash("sha256").update(secret).digest("hex");
/**
 * Type-bound invitation key derivation. The lookup key is domain-separated so a code can only
 * address a record of the kind it was issued as. The Developer kind is retired (owner decision
 * 2026-11-16, ADR-0146): no Developer invitation is issued or redeemable, so only the Owner
 * kind remains. Access type always comes from the server-side record.
 */
const OWNER_INVITE_CONTEXT = "lyre.owner.invite.v1";
type InvitationKind = "owner";
const PERMISSIONS_MANAGE: DaemonPermission = "permissions.manage";
/** The owner set every full-access device had before `permissions.manage` existed. */
const LEGACY_FULL_ACCESS_PERMISSIONS = OWNER_PERMISSIONS.filter(
  (permission) => permission !== PERMISSIONS_MANAGE,
);
/**
 * Project a stored Owner permission list. A full-access device from before
 * `permissions.manage` existed keeps its host-management authority by gaining the new
 * permission once; after any explicit permission edit (or a new invitation) the stored
 * list is authoritative, so the owner can remove that permission for good.
 */
function projectedPermissions(principal: Principal): DaemonPermission[] {
  return withSeparateDesktopControl(principal, withPermissionsManage(principal));
}
/**
 * COMPAT(desktopControl): before v0.2.8 a device that could use Remote Desktop could also control
 * it, and the owner path needed only `workspace.read` with `daemon.manage` (the `desktop.use`
 * name was not checked). A record written then keeps that: it gains `desktop.use` and
 * `desktop.control` once. After an explicit edit or a new invitation the stored list decides.
 */
function withSeparateDesktopControl(
  principal: Principal,
  permissions: DaemonPermission[],
): DaemonPermission[] {
  if (
    principal.desktopControlSplit === true ||
    principal.viewer ||
    principal.projectIds ||
    isReviewerPrincipal(principal.id)
  )
    return permissions;
  const hadDesktop =
    permissions.includes("desktop.use") ||
    (permissions.includes("workspace.read") && permissions.includes("daemon.manage"));
  if (!hadDesktop) return permissions;
  return [
    ...permissions,
    ...(["desktop.use", "desktop.control"] as const).filter(
      (permission) => !permissions.includes(permission),
    ),
  ];
}
/** Controlling a screen needs seeing it, so a list that only controls is not a valid choice. */
function controlWithoutView(permissions: readonly string[]): boolean {
  return permissions.includes("desktop.control") && !permissions.includes("desktop.use");
}
function withPermissionsManage(principal: Principal): DaemonPermission[] {
  const stored = principal.permissions.filter(isDaemonPermission);
  if (
    principal.permissionSetExplicit === true ||
    principal.viewer ||
    principal.projectIds ||
    isReviewerPrincipal(principal.id) ||
    stored.includes(PERMISSIONS_MANAGE) ||
    !LEGACY_FULL_ACCESS_PERMISSIONS.every((permission) => stored.includes(permission))
  )
    return stored;
  return [...stored, PERMISSIONS_MANAGE];
}
const digestFor = (_kind: InvitationKind, code: string) =>
  createHash("sha256").update(`${OWNER_INVITE_CONTEXT}\0${code}`).digest("hex");
const secret = () => randomBytes(32).toString("base64url");
const ownerCode = () => String(randomInt(0, 1000000)).padStart(6, "0");
/** Team members must never escalate to owner authority. */
export interface TeamPromotionGuard {
  assertNotTeamIdentity(publicKey: string): void;
}
export interface PrincipalAdmission {
  principalId: string;
  permissions: DaemonPermission[];
  /** Operator-signed Reviewer exception only (ADR-0075); never issued to a user-facing role. */
  developer?: { principalId: string; projectIds: string[] };
  /** A converted Developer record: holds no host permission (ADR-0146). */
  viewer?: true;
  /** A limited device's saved choice (ADR-0426). Only the session door acts on it. */
  toggles?: string[];
}
export class RemoteAccess {
  private teamGuard: TeamPromotionGuard | null = null;
  setTeamGuard(guard: TeamPromotionGuard | null) {
    this.teamGuard = guard;
  }
  private permissionsChanged:
    | ((principalId: string, permissions: DaemonPermission[], removed: boolean) => void)
    | null = null;
  /** The host applies an edited permission set to the device's live sessions. */
  onPermissionsChanged(
    listener: (principalId: string, permissions: DaemonPermission[], removed: boolean) => void,
  ) {
    this.permissionsChanged = listener;
  }
  private codeAttempts = 0;
  private codeAttemptsResetAt = 0;
  private get principals() {
    return this.store.read().owners;
  }
  private readonly invitations = new Map<
    string,
    {
      kind: InvitationKind;
      label: string;
      permissions: DaemonPermission[];
      /** Present for a limited device: it gets these and no host permission. */
      toggles?: string[];
      expires: number;
      pairedBy: string;
    }
  >();
  constructor(
    private readonly store: PairingSnapshot,
    private readonly revoked: (id: string) => void,
    private readonly reviewerPairing?: ReviewerPairing,
  ) {
    // Developer records written by an earlier build are read as Viewers from the first load.
    // No session exists yet, so nothing needs to be ended here; a blocked store fails closed
    // below because `requirePrincipal` projects the Viewer view in memory regardless.
    try {
      convertStoredDevelopers(this.store);
    } catch {
      // Storage repair is surfaced by the first real read or write.
    }
    try {
      this.replayAccountSweep();
    } catch {
      // The devices stay refused, and the owner is told the removal is unfinished.
    }
  }
  /** Finishes a removal an earlier run left behind. No session exists yet, so none is ended. */
  private replayAccountSweep() {
    const sweep = this.store.pendingAccountSweep();
    if (!sweep) return;
    // The swept devices are already refused, so a failed write changes no access. Declaring
    // `keepsAccess` leaves the other pairings working until a later sweep or restart succeeds.
    this.store.transaction(
      (state) => {
        for (const principal of state.owners) {
          if (!isSwept(principal, sweep.keepAccountId)) continue;
          principal.revoked = true;
          principal.wakeOnLan = false;
        }
      },
      { keepsAccess: true },
    );
    this.store.finishAccountSweep();
  }
  list() {
    return this.principals
      .filter((p) => !p.revoked)
      .map((principal) => {
        const {
          hash: _hash,
          revoked: _revoked,
          permissions: _permissions,
          permissionSetExplicit: _permissionSetExplicit,
          desktopControlSplit: _desktopControlSplit,
          accountId: _accountId,
          ...listed
        } = principal;
        // A Viewer holds no host authority; a limited device holds only what its toggles
        // open. Report that effective set, never the storage marker, so a client editing
        // the grant starts from what the device can actually do.
        const effective = principal.viewer
          ? principal.toggles
            ? togglesPermissions(effectiveToggles(principal.toggles))
            : []
          : projectedPermissions(principal);
        return Object.assign(listed, { permissions: effective });
      });
  }
  /** Upgrade barrier only. The encrypted handshake and owner admission still authorize the session. */
  allowsBrowserLanProof(proof: string, serverId: string, now = Date.now()): boolean {
    if (!/^[A-Za-z0-9_-]{43}$/.test(proof)) return false;
    const supplied = Buffer.from(proof, "base64url");
    if (supplied.length !== 32) return false;
    const window = Math.floor(now / OWNER_BROWSER_LAN_PROOF_WINDOW_MS);
    for (const principal of this.principals) {
      if (principal.revoked) continue;
      const key = Buffer.from(principal.hash, "hex");
      if (key.length !== 32) continue;
      for (const offset of [-1, 0, 1]) {
        const expected = createHmac("sha256", key)
          .update(ownerBrowserLanProofMessage(serverId, window + offset))
          .digest();
        if (timingSafeEqual(supplied, expected)) return true;
      }
    }
    return false;
  }
  /**
   * Validate an Owner approval without issuing or consuming an invitation. The owner
   * chooses any non-empty subset of the host's owner set; names outside that set (or
   * an empty choice) are refused. Stored in the host's canonical order.
   */
  validateOwnerApproval(raw: unknown) {
    const input = OwnerApprovalSchema.parse(raw);
    const requested = new Set(input.permissions);
    const permissions = OWNER_PERMISSIONS.filter((permission) => requested.has(permission));
    if (
      permissions.length !== requested.size ||
      permissions.length === 0 ||
      controlWithoutView(permissions)
    )
      throw new Error("OWNER_PERMISSION_REVIEW_REQUIRED");
    return { ...input, permissions };
  }
  approve(raw: unknown, pairedBy = pairingComputerLabel()) {
    const input = this.validateOwnerApproval(raw);
    return this.issue(input.label, input.permissions, pairedBy);
  }
  /** Invite a device that may do only what is named (ADR-0426). */
  approveLimited(
    input: { label?: string; toggles: readonly string[] },
    pairedBy = pairingComputerLabel(),
  ) {
    const toggles = checkedToggles(input.toggles);
    const permissions = togglesPermissions(effectiveToggles(toggles));
    return { ...this.issue(input.label, permissions, pairedBy, toggles), toggles };
  }
  /** Change what an already limited device may do. Full Access and Viewer devices are refused. */
  setToggles(principalId: string, requested: readonly string[]) {
    const toggles = checkedToggles(requested);
    const limited = (item: Principal) =>
      item.id === principalId && !item.revoked && item.viewer && !!item.toggles;
    // Refused before the transaction: an error thrown inside one closes the whole pairing store.
    if (!this.principals.some(limited)) throw new Error("OWNER_ACCOUNT_DENIED");
    this.store.transaction((state) => {
      const principal = state.owners.find(limited);
      if (principal) principal.toggles = toggles;
    });
    return toggles;
  }
  /**
   * Change what a paired device may do. Limited devices and Viewer records (a converted
   * Developer or an earlier restricted grant) become an Owner device holding exactly the
   * chosen permissions; their Viewer marker and toggles are cleared so the live session
   * switches to the new grant. Project-scoped records are refused.
   */
  setPermissions(principalId: string, requested: readonly string[], connectedAccounts?: boolean) {
    const owned: readonly string[] = OWNER_PERMISSIONS;
    const chosen = OWNER_PERMISSIONS.filter((permission) => requested.includes(permission));
    if (
      !chosen.length ||
      requested.some((permission) => !owned.includes(permission)) ||
      controlWithoutView(chosen)
    )
      throw new Error("OWNER_ACCOUNT_DENIED");
    const editable = (item: Principal) =>
      item.id === principalId && !item.revoked && !item.projectIds && !isReviewerPrincipal(item.id);
    // Refused before the transaction: an error thrown inside one closes the whole pairing store.
    const before = this.principals.find(editable);
    if (!before) throw new Error("OWNER_ACCOUNT_DENIED");
    // Capture the record's current shape before the transaction can mutate the same object.
    const wasViewer = before.viewer === true;
    const priorConnectedAccounts = before.connectedAccounts;
    const removed = projectedPermissions(before).some(
      (permission) => owned.includes(permission) && !requested.includes(permission),
    );
    // Names outside the owner set (a newer daemon's, or app.share) are not this edit's to change.
    const permissions = [...chosen, ...before.permissions.filter((p) => !owned.includes(p))];
    this.store.transaction((state) => {
      const principal = state.owners.find(editable);
      if (!principal) return;
      principal.permissions = permissions;
      // This list is now the owner's explicit choice; never backfill a new permission into it.
      principal.permissionSetExplicit = true;
      principal.desktopControlSplit = true;
      // An upgraded Viewer / limited device is now a Full Access Owner device. Keep the
      // storage schema truthful: Viewer markers only belong to restricted records.
      delete principal.viewer;
      delete principal.toggles;
      if (connectedAccounts !== undefined) principal.connectedAccounts = connectedAccounts;
      // A restricted device could not use the computer's accounts unless explicitly
      // switched on; an upgrade without that answer keeps the old off default.
      else if (wasViewer) principal.connectedAccounts = priorConnectedAccounts ?? false;
      // A device that becomes limited loses the accounts unless the owner says otherwise.
      else if (chosen.length < OWNER_PERMISSIONS.length) principal.connectedAccounts ??= false;
    });
    const granted = permissions.filter(isDaemonPermission);
    this.permissionsChanged?.(principalId, granted, removed);
    return granted;
  }
  /**
   * Whether agents acting for this device may use the owner's connected accounts. An id that was
   * never a pairing on this computer (a chat channel's own stamp) is not decided here.
   */
  allowsConnectedAccounts(principalId: string): boolean {
    try {
      const stored = this.principals.find((item) => item.id === principalId);
      if (!stored) return true;
      const current = stored.revoked ? this.rotatedSuccessor(principalId) : stored;
      if (!current) return false;
      return current.connectedAccounts ?? (!current.viewer && !current.projectIds);
    } catch {
      return false;
    }
  }
  private issue(
    label: string | undefined,
    permissions: DaemonPermission[],
    pairedBy: string,
    toggles?: string[],
  ) {
    for (const [key, invitation] of this.invitations)
      if (invitation.expires <= Date.now()) this.invitations.delete(key);
    if (this.invitations.size >= 32 || this.principals.length + this.invitations.size >= 256)
      throw new Error("OWNER_ACCESS_LIMIT");
    let code = ownerCode();
    while (this.invitations.has(digestFor("owner", code))) code = ownerCode();
    this.invitations.set(digestFor("owner", code), {
      kind: "owner",
      label: label ?? "",
      permissions,
      ...(toggles ? { toggles } : {}),
      pairedBy,
      expires: Date.now() + 300000,
    });
    // The invitation keeps what the owner approved; the code names what every app can read.
    return { code, permissions: invitationPermissions(permissions) };
  }
  /**
   * Dispatcher for the shared `lyre.owner.enroll` endpoint. Six-digit codes are Owner
   * invitations. Any other code can only be an operator-signed Reviewer code (ADR-0075); a
   * retired Developer invitation code is never redeemable (`DEVELOPER_INVITATION_DENIED`).
   */
  enroll(code: string, identity: VerifiedIdentity, deviceModel?: string) {
    if (/^\d{6}$/.test(code)) return this.enrollOwner(code, identity, deviceModel);
    return this.enrollReviewer(code, identity);
  }
  /** Redeem an owner invitation only. */
  enrollOwner(code: string, identity: VerifiedIdentity, deviceModel?: string) {
    const publicKey = identityKey(identity, "owner.enroll", code);
    this.teamGuard?.assertNotTeamIdentity(publicKey);
    if (/^\d{6}$/.test(code)) {
      this.reserveCodeAttempt();
    }
    const key = digestFor("owner", code),
      invitation = this.invitations.get(key);
    if (!invitation || invitation.expires <= Date.now()) throw new Error("OWNER_INVITATION_DENIED");
    if (invitation.kind !== "owner") throw new Error("OWNER_INVITATION_TYPE_MISMATCH");
    const credential = secret();
    // The issuer names the device where it can; the client-reported model is the
    // fallback for code-based enrollment, where the host types no name.
    const principal = {
      id: randomUUID(),
      label: invitation.label || deviceModel?.trim() || "Owner device",
      // A limited device is stored as a Viewer plus its toggles, so everything on the host that
      // does not read the toggles gives it nothing.
      ...(invitation.toggles
        ? {
            permissions: [...VIEWER_STORED_PERMISSIONS],
            viewer: true as const,
            toggles: invitation.toggles,
          }
        : {
            permissions: invitation.permissions,
            permissionSetExplicit: true as const,
            desktopControlSplit: true as const,
          }),
      hash: digest(credential),
      revoked: false,
      pairedBy: invitation.pairedBy,
      pairedAt: Date.now(),
    };
    this.store.transaction(
      (state) => {
        state.owners.push(principal);
        state.links.push({ family: "owner", grantId: principal.id, publicKey });
      },
      { keepsAccess: true },
    );
    this.invitations.delete(key);
    return {
      principalId: principal.id,
      label: principal.label,
      permissions: invitationPermissions(invitation.permissions),
      credential,
    };
  }
  /**
   * Account-authorized owner enrollment. `account` is a branded result of a live
   * fixed-service session for this host's bound owner account; a client cannot
   * construct it. The proven device key is what is stored and later revalidated.
   */
  enrollAccountOwner(
    identity: VerifiedIdentity,
    account: VerifiedOwnerAccount,
    deviceModel?: string,
  ) {
    assertVerifiedOwnerAccount(account);
    if (identity.operation !== "owner.account") throw new Error("PAIRING_IDENTITY_DENIED");
    this.teamGuard?.assertNotTeamIdentity(identity.publicKey);
    const credential = secret();
    const principal: Principal = {
      id: randomUUID(),
      label: deviceModel?.trim() || "Owner device",
      permissions: [...OWNER_PERMISSIONS],
      permissionSetExplicit: true as const,
      desktopControlSplit: true as const,
      hash: digest(credential),
      revoked: false,
      accountId: account.userId,
      pairedBy: "Owner account",
      pairedAt: Date.now(),
    };
    this.store.transaction(
      (state) => {
        state.owners.push(principal);
        state.links.push({ family: "owner", grantId: principal.id, publicKey: identity.publicKey });
      },
      { keepsAccess: true },
    );
    return {
      principalId: principal.id,
      label: principal.label,
      permissions: invitationPermissions(principal.permissions),
      credential,
    };
  }
  /**
   * Redeem an operator-signed Reviewer code only. The Developer invitation kind is retired, so
   * every other non-Owner code is refused.
   */
  enrollReviewer(code: string, identity: VerifiedIdentity) {
    const publicKey = identityKey(identity, "owner.enroll", code);
    this.teamGuard?.assertNotTeamIdentity(publicKey);
    if (!reviewerCodePrefixOf(code) || !this.reviewerPairing)
      throw new Error("DEVELOPER_INVITATION_DENIED");
    const credential = secret();
    const principal = this.reviewerPairing.enroll(code, publicKey, digest(credential));
    return {
      principalId: principal.id,
      label: principal.label,
      permissions: principal.permissions,
      credential,
      developer: { principalId: principal.id, projectIds: principal.projectIds! },
    };
  }
  reserveCodeAttempt() {
    if (Date.now() >= this.codeAttemptsResetAt) {
      this.codeAttempts = 0;
      this.codeAttemptsResetAt = Date.now() + 60_000;
    }
    if (++this.codeAttempts > 5) throw new Error("OWNER_PAIRING_RATE_LIMITED");
  }
  isOwnerInvitationActive(code: string): boolean {
    const invitation = this.invitations.get(digestFor("owner", code));
    return !!invitation && invitation.kind === "owner" && invitation.expires > Date.now();
  }
  /**
   * Drop one owner invitation. Used when a short-lived code is replaced before its
   * own expiry so the retired code cannot be redeemed through the enrollment lookup.
   */
  discardInvitation(code: string) {
    this.invitations.delete(digestFor("owner", code));
  }
  authenticate(credential: string) {
    const hash = digest(credential),
      principal = this.principals.find((p) => p.hash === hash && !p.revoked);
    if (!principal) throw new Error("OWNER_CREDENTIAL_DENIED");
    return this.requirePrincipal(principal.id);
  }
  markSeen(principalId: string) {
    const current = this.principals.find((item) => item.id === principalId && !item.revoked);
    if (!current || (current.lastSeenAt && Date.now() - current.lastSeenAt < 60_000)) return;
    this.store.transaction(
      (state) => {
        const principal = state.owners.find((item) => item.id === principalId && !item.revoked);
        if (principal) principal.lastSeenAt = Date.now();
      },
      { keepsAccess: true },
    );
  }
  /** Management needs an owner connection as well as a separately verified account. */
  requireAccountManager(credential: string) {
    const admission = this.authenticate(credential);
    const principal = this.principals.find((p) => p.id === admission.principalId);
    if (
      !principal ||
      principal.projectIds ||
      principal.viewer ||
      // An edited device manages other devices only while it holds this.
      !admission.permissions.includes("access.manage")
    )
      throw new Error("OWNER_ACCOUNT_DENIED");
    return admission;
  }
  /** Revalidate an already authenticated principal for an active host-owned session. */
  allowsAccountOwner(principalId: string, userId: string): boolean {
    try {
      const admission = this.requirePrincipal(principalId);
      return (
        !admission.developer &&
        admission.permissions.includes("daemon.manage") &&
        this.principals.some(
          (principal) =>
            principal.id === principalId && principal.accountId === userId && !principal.revoked,
        )
      );
    } catch {
      return false;
    }
  }

  /**
   * Re-enrolling a device through its owner account issues a fresh grant and retires the
   * previous one. Work stamped with the retired grant (agents, their tool calls) keeps the
   * same owner, so it follows to the newest live grant that the same device key holds under
   * the same account. Nothing else rotates: manual pairings, viewer and reviewer grants,
   * a different device key or account, and a device with no live grant stay revoked.
   */
  private rotatedSuccessor(principalId: string) {
    const state = this.store.read();
    const retired = state.owners.find((p) => p.id === principalId);
    if (!retired?.revoked || !retired.accountId || retired.projectIds || retired.viewer)
      return undefined;
    if (isReviewerPrincipal(retired.id)) return undefined;
    const deviceKey = state.links.find(
      (link) => link.family === "owner" && link.grantId === retired.id,
    )?.publicKey;
    if (!deviceKey) return undefined;
    const sameDevice = new Set(
      state.links
        .filter((link) => link.family === "owner" && link.publicKey === deviceKey)
        .map((link) => link.grantId),
    );
    return state.owners
      .filter(
        (p) =>
          sameDevice.has(p.id) &&
          !p.revoked &&
          !p.projectIds &&
          !p.viewer &&
          p.accountId === retired.accountId &&
          (p.pairedAt ?? 0) > (retired.pairedAt ?? 0) &&
          !isReviewerPrincipal(p.id),
      )
      .sort((a, b) => (b.pairedAt ?? 0) - (a.pairedAt ?? 0))[0];
  }
  /** Revalidate an already authenticated principal for an active host-owned session. */
  requirePrincipal(principalId: string): PrincipalAdmission {
    const principal =
      this.principals.find((p) => p.id === principalId && !p.revoked) ??
      this.rotatedSuccessor(principalId);
    if (!principal) throw new Error("OWNER_CREDENTIAL_DENIED");
    if (isReviewerPrincipal(principal.id) && !this.reviewerPairing?.allowsPrincipal(principal))
      throw new Error("OWNER_CREDENTIAL_DENIED");
    // A Developer record that appears after startup (restored store, older daemon write) is
    // converted here, and its live sessions are dropped to no permissions. Even if the write
    // fails the caller only ever sees the Viewer projection.
    let current: Principal = principal;
    if (isDeveloperRecord(principal)) {
      try {
        convertStoredDevelopers(this.store);
      } catch {
        // Fail closed below: the in-memory projection is already a Viewer.
      }
      current = viewerFromDeveloper(principal);
      try {
        this.revoked(principal.id);
      } catch {
        // Session teardown is best effort; the next check still sees a Viewer.
      }
    }
    // A limited device still holds no host permission here. Only the session door reads its
    // toggles; every other caller sees a Viewer and refuses.
    if (current.viewer)
      return {
        principalId: current.id,
        permissions: [],
        viewer: true,
        ...(current.toggles ? { toggles: current.toggles } : {}),
      };
    // A project list limits a grant to those projects (today only a Reviewer carries one). The
    // session host on this base does not enforce it, so admitting the grant would open every
    // project. Refuse until requests and outgoing data are limited to the list again.
    if (principal.projectIds) throw new Error("OWNER_CREDENTIAL_DENIED");
    return {
      principalId: principal.id,
      // Unknown stored permissions belong to a newer daemon. Preserve them in
      // SQLite, but never grant or advertise them from this runtime.
      permissions: projectedPermissions(principal),
    };
  }
  /**
   * Explicit per-device Wake-on-LAN opt-in. Default off: absent means off, and a
   * revoked principal never wakes. Returns false when the principal is unknown.
   */
  setWakeEnabled(principalId: string, enabled: boolean): boolean {
    let found = false;
    this.store.transaction(
      (state) => {
        const principal = state.owners.find((p) => p.id === principalId);
        if (!principal || principal.viewer || isDeveloperRecord(principal)) return;
        principal.wakeOnLan = enabled;
        found = true;
      },
      { keepsAccess: enabled },
    );
    return found;
  }
  /**
   * Wake-on-LAN permission. An explicit host wake rule is the Overview switch: disabled denies
   * every role; enabled admits live Owners (legacy Developer thresholds are read as Owner-only
   * because Developer records are converted to Viewers). Without a rule, the legacy per-device
   * opt-in remains the gate so older clients and saved flags keep working.
   */
  wakeAllowed(principalId: string, policy?: HostRemoteAccess): boolean {
    const principal = this.principals.find((p) => p.id === principalId && !p.revoked);
    if (
      !principal ||
      principal.viewer ||
      principal.projectIds?.length ||
      isDeveloperRecord(principal) ||
      isReviewerPrincipal(principal.id)
    )
      return false;
    const rule = policy?.wake;
    if (rule) {
      return rule.enabled && (rule.minimumRole === "owner" || rule.minimumRole === "developer");
    }
    return principal.wakeOnLan === true;
  }
  revoke(id: string) {
    try {
      this.store.transaction((state) => {
        const principal = state.owners.find((p) => p.id === id);
        if (!principal) throw new Error("OWNER_CREDENTIAL_DENIED");
        principal.revoked = true;
        // Drop the wake opt-in with the device: a revoked principal can never wake.
        principal.wakeOnLan = false;
      });
    } finally {
      this.revoked(id);
    }
  }
  /**
   * Retire every owner principal enrolled through an account other than
   * `keepAccountId`. The composition root calls this when the host's bound owner
   * account changes (or clears), so a device admitted under the previous account
   * loses its live owner authority. Manually paired owners carry no account link
   * and are untouched.
   */
  revokeEnrolledAccountOwners(keepAccountId: string | null): void {
    const unfinished = this.store.pendingAccountSweep();
    // An unfinished removal is never narrowed: signing that account in again must not restore
    // the devices it set out to remove.
    const keep = unfinished && unfinished.keepAccountId !== keepAccountId ? null : keepAccountId;
    try {
      const stale = this.store
        .storedOwners()
        .filter((principal) => !principal.revoked && isSwept(principal, keep));
      // Recorded before the first removal, so a restart cannot admit a device this one misses.
      if (stale.length) this.store.beginAccountSweep(keep);
      let failure: { error: unknown } | undefined;
      for (const principal of stale) {
        // Attempt every stale device, so each one's live sessions end, then report the failure.
        try {
          this.revoke(principal.id);
        } catch (error) {
          failure ??= { error };
        }
      }
      if (failure) throw failure.error;
      this.store.finishAccountSweep();
    } catch (error) {
      // The previous account must not keep Owner access because it could not be withdrawn,
      // now or after a restart.
      this.store.beginAccountSweep(keep);
      this.store.block();
      throw error;
    }
  }
  link(credential: string, identity: VerifiedIdentity) {
    const principal = this.authenticate(credential);
    this.store.link(
      "owner",
      principal.principalId,
      identityKey(identity, "owner.link", credential),
    );
    return { linked: true };
  }
}
