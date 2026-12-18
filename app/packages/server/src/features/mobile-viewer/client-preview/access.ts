import { createHash, randomBytes, randomUUID } from "node:crypto";
import { z } from "zod";
import {
  NativeBrowserLanProofSchema,
  NATIVE_PREVIEW_CREDENTIAL_CONTEXT,
} from "@getpaseo/protocol/native-browser-lan";
import { allowsNativeBrowserLanProof } from "./native-browser-lan.js";
import {
  NativePreviewGrantScopeSchema,
  type NativePreviewGrantScope,
} from "@getpaseo/protocol/native-preview";
import {
  PreviewStreamScopeSchema,
  type PreviewStreamScope,
} from "@getpaseo/protocol/client-preview";
import type { PreviewTarget } from "./sessions.js";
import { isSharedItemTarget } from "./shared-item-target.js";
import {
  TIER_LIMITS,
  deviceLimitError,
  type TierLimits,
} from "../../account-billing/entitlements/tier-limits.js";

import {
  PairingSnapshot,
  PreviewLaunchPolicySchema,
  identityKey,
  type VerifiedIdentity,
  type Device,
  pairingComputerLabel,
} from "../../pairing/client-identity/index.js";
export { PreviewLaunchPolicySchema };
export type PreviewLaunchPolicy = Device["launchPolicy"];
const digest = (value: string) => createHash("sha256").update(value).digest("hex");
/**
 * Type-bound invitation key derivation. Viewer codes share their 256-bit
 * secret format with developer/team codes, so the lookup key is
 * domain-separated: a code issued by any other authority can never address a
 * viewer record, no matter how the link fragment is relabeled. The app scope
 * (target + launch policy) always comes from the server-side record.
 */
const PREVIEW_INVITE_CONTEXT = "lyre.preview.invite.v1";
const digestFor = (code: string) =>
  createHash("sha256").update(`${PREVIEW_INVITE_CONTEXT}\0${code}`).digest("hex");
// Older readers ignore unknown fields. Domain separation makes a restricted grant
// unusable by those readers, while preserving every existing credential hash.
const credentialDigest = (value: string, policy: PreviewLaunchPolicy, native = false) => {
  if (native) return digest(`${NATIVE_PREVIEW_CREDENTIAL_CONTEXT}\0${value}`);
  return digest(policy === "attach-only" ? `lyre.preview.attach-only.v1\0${value}` : value);
};
const secret = () => randomBytes(32).toString("base64url");
const sameTarget = (left: PreviewTarget, right: PreviewTarget) =>
  left.workspaceId === right.workspaceId && left.scriptName === right.scriptName;

/** A device-shaped grant the host minted from a verified account decision. It is
 * never persisted: it lives for the daemon lifetime and is rechecked live. */
export interface AccountRestoredDevice extends Device {
  readonly accountRestored: true;
}

interface AccountGrant {
  id: string;
  accountId: string;
  appId: string;
  target: PreviewTarget;
  publicKey: string;
  hash: string;
  label: string;
  launchPolicy: "attach-only";
}

/** Only the composition root may approve a grant. No authority is inferred from pairing metadata. */
export class PreviewAccess {
  private readonly revocationListeners = new Set<(id: string) => void>();
  private readonly desktopAccessRemovalListeners = new Set<(id: string) => void>();
  onDesktopAccessRemoved(listener: (id: string) => void): () => void {
    this.desktopAccessRemovalListeners.add(listener);
    return () => this.desktopAccessRemovalListeners.delete(listener);
  }
  onRevocation(listener: (id: string) => void): () => void {
    this.revocationListeners.add(listener);
    return () => this.revocationListeners.delete(listener);
  }
  private notifyRevoked(id: string): void {
    this.onRevoke(id);
    for (const listener of this.revocationListeners) {
      try {
        listener(id);
      } catch {
        // One observer cannot prevent grant revocation or other session teardown.
      }
    }
  }
  private get devices() {
    return this.store.read().previews;
  }
  /** In-memory app-only grants minted from a verified account decision. */
  private readonly accountGranted = new Map<string, AccountGrant>();
  private accountGrantCheck = false;
  private readonly invitations = new Map<
    string,
    {
      label: string;
      target: PreviewTarget;
      expires: number;
      launchPolicy: PreviewLaunchPolicy;
      nativeScope?: NativePreviewGrantScope;
      /**
       * The stream source this invitation's viewer may be shown through. It is
       * an explicit owner choice made at share time, not something the host
       * infers from the target, so it cannot silently widen what a share exposes.
       */
      streamScope?: PreviewStreamScope;
      allowBuildDownloads?: true;
      /**
       * Admits exactly one browser to the pinned LAN listener for this
       * invitation. It is stored on the invitation record so every existing
       * teardown path — enroll, cancel, expiry prune — retires it for free.
       */
      browserLanToken: string;
    }
  >();
  constructor(
    private readonly store: PairingSnapshot,
    private readonly onRevoke: (id: string) => void,
    /** Verified tier limits; defaults to Free so a missing lease fails closed. */
    private readonly limits: () => TierLimits = () => TIER_LIMITS.free,
    /** Live account decision backing host-issued app-only grants; absent denies. */
    private readonly accountGrants?: { stillAuthorized(accountId: string, appId: string): boolean },
    private readonly viewerApps?: { get(workspaceId: string): PreviewTarget | undefined },
  ) {}
  private effective<
    T extends {
      target: PreviewTarget;
      nativeScope?: unknown;
      streamScope?: unknown;
      allowBuildDownloads?: true;
    },
  >(device: T): T {
    // A shared item's grant is for that item only; the workspace's viewer app never replaces it.
    if (device.nativeScope || isSharedItemTarget(device.target)) return device;
    const target = this.viewerApps?.get(device.target.workspaceId);
    if (!target || sameTarget(target, device.target)) return device;
    // Source-specific media and package permissions never transfer to another app.
    const result = { ...device, target };
    delete result.streamScope;
    delete result.allowBuildDownloads;
    return result;
  }
  viewerIds(workspaceId: string): string[] {
    return [
      ...this.devices
        .filter(
          (d) =>
            !d.revoked &&
            !d.nativeScope &&
            !isSharedItemTarget(d.target) &&
            d.target.workspaceId === workspaceId,
        )
        .map((d) => d.id),
      ...[...this.accountGranted.values()]
        .filter((d) => !isSharedItemTarget(d.target) && d.target.workspaceId === workspaceId)
        .map((d) => d.id),
    ];
  }
  viewerIdsForTarget(target: PreviewTarget): string[] {
    return [
      ...this.devices.filter((device) => !device.revoked && !device.nativeScope),
      ...this.accountGranted.values(),
    ]
      .filter((device) => sameTarget(this.effective(device).target, target))
      .map((device) => device.id);
  }
  /** Paired devices still consuming the tier cap; revoked devices do not. */
  private liveDevices(): number {
    return (
      this.devices.reduce((count, device) => count + (device.revoked ? 0 : 1), 0) +
      this.accountGranted.size
    );
  }
  private assertDeviceCapacity(): void {
    const tier = this.limits();
    if (this.liveDevices() >= tier.pairedDevices)
      throw deviceLimitError(tier.id, tier.pairedDevices);
  }
  list() {
    return this.devices
      .filter((d) => !d.revoked)
      .map((device) => this.effective(device))
      .map(({ hash: _hash, revoked: _revoked, ...d }) => d);
  }
  /** Retain removal of legacy desktop grants; Viewers may only use shared apps. */
  setDesktopAccess(id: string, enabled: boolean): void {
    if (enabled) throw new Error("PREVIEW_ACCESS_DENIED");
    this.store.transaction((state) => {
      const device = state.previews.find((entry) => entry.id === id && !entry.revoked);
      if (!device) throw new Error("PREVIEW_ACCESS_DENIED");
      delete device.desktopAccess;
    });
    if (!enabled) for (const listener of this.desktopAccessRemovalListeners) listener(id);
  }
  approve(
    label: string,
    target: PreviewTarget,
    launchPolicy: PreviewLaunchPolicy = "start-or-attach",
    nativeScope?: NativePreviewGrantScope,
    streamScope?: PreviewStreamScope,
    allowBuildDownloads?: true,
  ): string {
    PreviewLaunchPolicySchema.parse(launchPolicy);
    const scope = nativeScope ? NativePreviewGrantScopeSchema.parse(nativeScope) : undefined;
    const stream = streamScope ? PreviewStreamScopeSchema.parse(streamScope) : undefined;
    if (scope && launchPolicy !== "attach-only") throw new Error("PREVIEW_ACCESS_DENIED");
    const now = Date.now();
    this.pruneExpired(now);
    if (this.invitations.size >= 32 || this.devices.length + this.invitations.size >= 256)
      throw new Error("PREVIEW_ACCESS_UNAVAILABLE");
    this.assertDeviceCapacity();
    this.cancel(target);
    const code = secret();
    this.invitations.set(digestFor(code), {
      label: label.trim().slice(0, 80),
      target: { ...target },
      expires: now + 300000,
      launchPolicy,
      ...(scope ? { nativeScope: scope } : {}),
      ...(stream ? { streamScope: stream } : {}),
      ...(allowBuildDownloads === true ? { allowBuildDownloads: true } : {}),
      browserLanToken: randomBytes(24).toString("hex"),
    });
    return code;
  }
  /**
   * The LAN token for a still-pending invitation, or undefined once it has been
   * consumed, cancelled or expired. The owner route embeds this in the direct
   * offer; the LAN listener validates the presented bearer against the same
   * live record, so a token is never valid outside its own invitation.
   */
  browserLanTokenFor(code: string): string | undefined {
    const invitation = this.invitations.get(digestFor(code));
    if (!invitation || invitation.expires <= Date.now()) return undefined;
    return invitation.browserLanToken;
  }
  /**
   * Whether a presented bearer matches a live invitation. A page that reaches
   * the LAN listener without an invitation cannot satisfy this, which is what
   * keeps a drive-by page out; the encrypted admission that follows is still
   * required before any app data moves.
   */
  allowsBrowserLan(token: string): boolean {
    if (!/^[a-f0-9]{48}$/.test(token)) return false;
    const now = Date.now();
    for (const invitation of this.invitations.values())
      if (invitation.expires > now && invitation.browserLanToken === token) return true;
    return false;
  }
  /** Saved native app-only grants have a separate timed proof after enrollment. */
  allowsNativeBrowserLan(proof: string, serverId: string, now = Date.now()): boolean {
    const parsed = NativeBrowserLanProofSchema.safeParse(proof);
    if (!parsed.success) return false;
    const device = this.devices.find((entry) => entry.id === parsed.data.deviceId);
    if (!device || device.revoked || !device.nativeScope || device.launchPolicy !== "attach-only")
      return false;
    return allowsNativeBrowserLanProof({
      proof,
      now,
      credentialHash: device.hash,
      binding: {
        serverId,
        deviceId: device.id,
        projectId: device.nativeScope.projectId,
        workspaceId: device.target.workspaceId,
        scriptName: device.target.scriptName,
        targetId: device.nativeScope.targetId,
        grant: device.nativeScope.grant,
      },
    });
  }
  enroll(code: string, identity: VerifiedIdentity) {
    const publicKey = identityKey(identity, "preview.enroll", code);
    const key = digestFor(code);
    const invitation = this.invitations.get(key);
    if (!invitation || invitation.expires <= Date.now()) throw new Error("PREVIEW_ACCESS_DENIED");
    this.assertDeviceCapacity();
    const credential = secret();
    const device = {
      id: randomUUID(),
      label: invitation.label,
      target: invitation.target,
      hash: credentialDigest(credential, invitation.launchPolicy, Boolean(invitation.nativeScope)),
      launchPolicy: invitation.launchPolicy,
      ...(invitation.nativeScope ? { nativeScope: invitation.nativeScope } : {}),
      ...(invitation.streamScope ? { streamScope: invitation.streamScope } : {}),
      ...(invitation.allowBuildDownloads ? { allowBuildDownloads: true as const } : {}),
      revoked: false,
      pairedBy: pairingComputerLabel(),
      pairedAt: Date.now(),
    };
    this.store.transaction(
      (state) => {
        state.previews.push(device);
        state.links.push({ family: "preview", grantId: device.id, publicKey });
      },
      { keepsAccess: true },
    );
    this.invitations.delete(key);
    return {
      credential,
      id: device.id,
      label: device.label,
      ...(device.nativeScope
        ? { nativePreview: { target: { ...device.target }, scope: { ...device.nativeScope } } }
        : {}),
      // Reported so a remote client learns its granted source from the host
      // rather than from anything the invitation link claimed. Optional, so a
      // client that predates it is unaffected.
      ...(device.streamScope ? { streamSourceId: device.streamScope.sourceId } : {}),
    };
  }
  /** Every live grant for one exact target, including account-restored ones. */
  grantIdsFor(target: PreviewTarget): string[] {
    return [
      ...this.devices.filter((d) => !d.revoked && !d.nativeScope),
      ...this.accountGranted.values(),
    ]
      .filter((d) => sameTarget(d.target, target))
      .map((d) => d.id);
  }
  /** An unexpired invitation still waits for this exact target. */
  hasInvitation(target: PreviewTarget): boolean {
    this.pruneExpired(Date.now());
    return [...this.invitations.values()].some((value) => sameTarget(value.target, target));
  }
  /** Cancel all pending invitations for one app without changing enrolled clients. */
  cancel(target: PreviewTarget): void {
    for (const [key, invitation] of this.invitations)
      if (sameTarget(invitation.target, target)) this.invitations.delete(key);
  }
  authenticate(credential: string): Device | AccountRestoredDevice {
    const device = this.devices.find(
      (d) =>
        d.hash === credentialDigest(credential, d.launchPolicy, Boolean(d.nativeScope)) &&
        !d.revoked,
    );
    if (device) return this.effective(device);
    const grant = [...this.accountGranted.values()].find(
      (candidate) => candidate.hash === credentialDigest(credential, candidate.launchPolicy),
    );
    if (!grant || !this.accountGrantStillAuthorized(grant))
      throw new Error("PREVIEW_ACCESS_DENIED");
    return this.effective({
      id: grant.id,
      label: grant.label,
      hash: grant.hash,
      target: { ...grant.target },
      revoked: false,
      launchPolicy: grant.launchPolicy,
      accountRestored: true as const,
    });
  }
  markSeen(id: string) {
    const current = this.devices.find((item) => item.id === id && !item.revoked);
    if (!current || (current.lastSeenAt && Date.now() - current.lastSeenAt < 60_000)) return;
    this.store.transaction(
      (state) => {
        const device = state.previews.find((item) => item.id === id && !item.revoked);
        if (device) device.lastSeenAt = Date.now();
      },
      { keepsAccess: true },
    );
  }
  allows(id: string, target: PreviewTarget) {
    const granted = this.accountGranted.get(id);
    if (granted)
      return (
        sameTarget(this.effective(granted).target, target) &&
        this.accountGrantStillAuthorized(granted)
      );
    return this.devices.some(
      (d) => d.id === id && !d.revoked && sameTarget(this.effective(d).target, target),
    );
  }
  /** Original app identity still backs account authorization and its revocation. */
  allowsOriginalGrant(id: string, target: PreviewTarget) {
    return this.devices.some(
      (d) =>
        d.id === id &&
        !d.revoked &&
        d.target.workspaceId === target.workspaceId &&
        d.target.scriptName === target.scriptName,
    );
  }
  originalTarget(id: string): PreviewTarget {
    const device = this.devices.find((d) => d.id === id && !d.revoked);
    if (!device) throw new Error("PREVIEW_ACCESS_DENIED");
    return { ...device.target };
  }
  allowsBuildDownloads(id: string, target: PreviewTarget): boolean {
    return this.devices.some(
      (device) =>
        device.id === id &&
        !device.revoked &&
        device.allowBuildDownloads === true &&
        sameTarget(this.effective(device).target, device.target) &&
        sameTarget(device.target, target),
    );
  }
  /**
   * Host-issued app-only grants from a verified account decision. One grant per
   * (account, app, client key); a repeat restore rotates its credential, and the
   * same key restoring another account first retires the previous account's
   * grants through the existing onRevoke owner. One-time invitations are never
   * consumed and nothing is persisted. Inputs are host-resolved values, never
   * client-supplied identifiers.
   */
  grantAccountGrants(input: {
    accountId: string;
    publicKey: string;
    apps: readonly { appId: string; workspaceId: string; scriptName: string }[];
  }): Array<{ appId: string; workspaceId: string; scriptName: string; credential: string }> {
    const accountId = z.string().min(1).max(200).parse(input.accountId);
    const publicKey = z
      .string()
      .regex(/^[A-Za-z0-9+/]{43}=$/)
      .parse(input.publicKey);
    const apps = z
      .array(
        z
          .object({
            appId: z.string().uuid(),
            workspaceId: z.string().min(1).max(200),
            scriptName: z.string().min(1).max(200),
          })
          .strict(),
      )
      .min(1)
      .max(256)
      .parse(input.apps);
    if (new Set(apps.map((app) => app.appId)).size !== apps.length)
      throw new Error("ACCOUNT_APP_ID_INVALID");
    if (!this.accountGrants) throw new Error("PREVIEW_ACCESS_DENIED");
    for (const [id, grant] of this.accountGranted)
      if (grant.publicKey === publicKey && grant.accountId !== accountId) {
        // One client key holds grants for one account at a time.
        this.accountGranted.delete(id);
        this.notifyRevoked(id);
      }
    const existing = new Map<string, AccountGrant>();
    for (const grant of this.accountGranted.values())
      if (grant.accountId === accountId && grant.publicKey === publicKey)
        existing.set(grant.appId, grant);
    const added = apps.filter((app) => !existing.has(app.appId)).length;
    const tier = this.limits();
    if (this.liveDevices() + added > tier.pairedDevices)
      throw deviceLimitError(tier.id, tier.pairedDevices);
    return apps.map((app) => {
      const credential = secret();
      const hash = credentialDigest(credential, "attach-only");
      const prior = existing.get(app.appId);
      if (prior) prior.hash = hash;
      else {
        const grant: AccountGrant = {
          id: randomUUID(),
          accountId,
          appId: app.appId,
          target: { workspaceId: app.workspaceId, scriptName: app.scriptName },
          publicKey,
          hash,
          label: "Account app",
          launchPolicy: "attach-only",
        };
        this.accountGranted.set(grant.id, grant);
      }
      return {
        appId: app.appId,
        workspaceId: app.workspaceId,
        scriptName: app.scriptName,
        credential,
      };
    });
  }
  /** Drop grants whose live decision or stable app identity is gone; each
   * removal closes its sessions through the existing onRevoke owner. */
  pruneAccountGrants(): void {
    for (const [id, grant] of this.accountGranted)
      if (!this.accountGrantStillAuthorized(grant)) {
        this.accountGranted.delete(id);
        this.notifyRevoked(id);
      }
  }
  private accountGrantStillAuthorized(grant: AccountGrant): boolean {
    // A nested decision through the live checker fails closed instead of recursing.
    if (this.accountGrantCheck) return false;
    this.accountGrantCheck = true;
    try {
      return this.accountGrants?.stillAuthorized(grant.accountId, grant.appId) ?? false;
    } finally {
      this.accountGrantCheck = false;
    }
  }
  /** Exact native sharing is independent of a web-service grant and cannot start a build. */
  allowsNative(
    id: string,
    target: PreviewTarget,
    projectId: string,
    targetId: string,
    grant: "view" | "control",
  ): boolean {
    return this.devices.some(
      (device) =>
        device.id === id &&
        !device.revoked &&
        sameTarget(device.target, target) &&
        device.nativeScope?.projectId === projectId &&
        device.nativeScope.targetId === targetId &&
        (device.nativeScope.grant === "control" || grant === "view"),
    );
  }
  revoke(id: string) {
    const granted = this.accountGranted.get(id);
    if (granted) {
      this.accountGranted.delete(id);
      this.notifyRevoked(id);
      return;
    }
    // Fail closed in memory and end active connections even if disk persistence fails.
    try {
      this.store.transaction((state) => {
        const device = state.previews.find((d) => d.id === id);
        if (!device) throw new Error("PREVIEW_ACCESS_DENIED");
        device.revoked = true;
      });
    } finally {
      this.notifyRevoked(id);
    }
    // Revoking an original grant retires every app-only grant derived from the
    // live account decision that no longer holds.
    this.pruneAccountGrants();
  }
  private pruneExpired(now: number) {
    for (const [key, invitation] of this.invitations)
      if (invitation.expires <= now) this.invitations.delete(key);
  }
  link(credential: string, identity: VerifiedIdentity) {
    const device = this.authenticate(credential);
    const publicKey = identityKey(identity, "preview.link", credential);
    if ("accountRestored" in device) {
      if (this.accountGranted.get(device.id)?.publicKey !== publicKey)
        throw new Error("PAIRING_IDENTITY_DENIED");
    } else this.store.link("preview", device.id, publicKey);
    return { linked: true };
  }
}
