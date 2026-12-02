import { createHash, randomBytes, randomUUID } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import {
  TEAM_BAN_NOT_FOUND,
  TEAM_JOIN_DENIED,
  TEAM_MEMBER_PROMOTION_DENIED,
  TEAM_INVITE_EXPIRED,
  TeamCreateRequestSchema,
  TeamSchema,
  isTeamInviteExpired,
  type Team,
  type TeamBan,
  type TeamMember,
} from "@getpaseo/protocol/team-access";
import type { PreviewTarget } from "./sessions.js";
import { TeamBuildDownloads } from "./team-downloads.js";
import {
  PairingSnapshot,
  identityKey,
  pairingComputerLabel,
  type VerifiedIdentity,
} from "../../pairing/client-identity/index.js";
import {
  TIER_LIMITS,
  deviceLimitError,
  featureUnavailableError,
  type TierLimits,
} from "../../account-billing/entitlements/tier-limits.js";

const TEAM_FILE = "client-preview-teams.json";
const MAX_TEAMS = 32;

const TeamBindingSchema = z
  .object({
    publicKey: z.string().min(1).max(200),
    teamId: z.string().min(1).max(128),
    deviceId: z.string().min(1).max(128),
  })
  .strict();

/**
 * A persisted team invitation. Only the SHA-256 hash of the bearer code is stored,
 * so a stolen file cannot be replayed as a live link. `expires` is the epoch-ms
 * instant the team stamped when the invitation was minted.
 */
const TeamInvitationRecordSchema = z
  .object({
    hash: z.string().min(1).max(128),
    teamId: z.string().min(1).max(128),
    expires: z.number().int().positive(),
  })
  .strict();

const TeamFileSchema = z
  .object({
    // v1 files predate persisted invitations; they parse unchanged because
    // `invitations` defaults to an empty array.
    version: z.union([z.literal(1), z.literal(2)]),
    teams: z.array(TeamSchema).max(MAX_TEAMS),
    members: z.record(z.string(), z.array(z.string().min(1).max(128)).max(256)),
    // `bans` is team-scoped; `hostBans` is the escalated denylist applied to every
    // team once an identity is banned a second time (see `ban`).
    bans: z.record(z.string(), z.array(z.string().min(1).max(200)).max(512)),
    hostBans: z.array(z.string().min(1).max(200)).max(512).default([]),
    bindings: z.array(TeamBindingSchema).max(512),
    invitations: z
      .array(TeamInvitationRecordSchema)
      .max(MAX_TEAMS * 2)
      .default([]),
  })
  .strict();

type TeamFile = z.infer<typeof TeamFileSchema>;

const emptyFile = (): TeamFile => ({
  version: 2,
  teams: [],
  members: {},
  bans: {},
  hostBans: [],
  bindings: [],
  invitations: [],
});

const digest = (value: string) => createHash("sha256").update(value).digest("hex");
const secret = () => randomBytes(32).toString("base64url");

export interface TeamDevice {
  credential: string;
  id: string;
  label: string;
  target: PreviewTarget;
}

/**
 * Named groups under User (app-preview) access. A team shares a fixed set of app
 * targets through one multi-use invitation with a host-chosen expiry. Membership
 * and bans persist in `client-preview-teams.json`; grants themselves stay normal
 * preview devices so listing, sessions, and revocation keep working unchanged.
 */
export class TeamAccess {
  private readonly file: string;
  private state: TeamFile;
  private readonly invitations = new Map<string, { teamId: string; expires: number }>();
  private readonly downloads: TeamBuildDownloads;

  constructor(
    home: string,
    private readonly store: PairingSnapshot,
    private readonly onRevoke: (id: string) => void = () => {},
    private readonly now: () => number = Date.now,
    /** Verified tier limits; defaults to Free so a missing lease fails closed. */
    private readonly limits: () => TierLimits = () => TIER_LIMITS.free,
  ) {
    this.file = path.join(home, TEAM_FILE);
    this.state = this.load();
    this.downloads = new TeamBuildDownloads(home);
    for (const record of this.state.invitations)
      this.invitations.set(record.hash, { teamId: record.teamId, expires: record.expires });
  }

  /** Paired devices still consuming the tier cap; revoked devices do not. */
  private liveDevices(): number {
    return this.store
      .read()
      .previews.reduce((count, device) => count + (device.revoked ? 0 : 1), 0);
  }
  private assertDeviceCapacity(): void {
    const tier = this.limits();
    if (!tier.teamFeatures) throw featureUnavailableError(tier.id, "teamFeatures");
    if (this.liveDevices() >= tier.pairedDevices)
      throw deviceLimitError(tier.id, tier.pairedDevices);
  }

  createTeam(raw: unknown): Team {
    const input = TeamCreateRequestSchema.parse(raw);
    this.pruneExpiredInvitations();
    if (this.state.teams.length >= MAX_TEAMS) throw new Error("TEAM_LIMIT_REACHED");
    this.assertDeviceCapacity();
    const createdAt = this.now();
    const team: Team = {
      id: randomUUID(),
      name: input.name.trim(),
      ...(input.createdBy ? { createdBy: input.createdBy } : {}),
      createdAt,
      inviteExpiresAt: createdAt + input.expiresInMs,
      targets: input.targets.map((target) => Object.assign({}, target)),
      ...(input.streamSourceId ? { streamSourceId: input.streamSourceId } : {}),
    };
    if (input.allowBuildDownloads) this.downloads.set(team.id, true);
    this.state.teams.push(team);
    try {
      this.save();
    } catch (error) {
      this.state.teams = this.state.teams.filter((item) => item.id !== team.id);
      if (input.allowBuildDownloads) this.downloads.set(team.id, false);
      throw error;
    }
    return team;
  }

  listTeams(): Team[] {
    return this.state.teams.map((team) => ({
      ...team,
      targets: team.targets.map((t) => ({ ...t })),
    }));
  }
  buildDownloadPreferences(): Record<string, true> {
    return Object.fromEntries(
      this.state.teams
        .filter((team) => this.downloads.allows(team.id))
        .map((team) => [team.id, true as const]),
    );
  }

  getTeam(teamId: string): Team {
    const team = this.state.teams.find((item) => item.id === teamId);
    if (!team) throw new Error(TEAM_JOIN_DENIED);
    return team;
  }

  createInvitation(teamId: string): { code: string; teamId: string; expiresAt: number } {
    const team = this.getTeam(teamId);
    this.pruneExpiredInvitations();
    // One live link per team: minting replaces any prior (possibly expired) code so a
    // create after expiry always yields a usable link and never leaves a dead one behind.
    for (const [key, invitation] of this.invitations)
      if (invitation.teamId === team.id) this.invitations.delete(key);
    // An expired window is renewed with the host's original duration; a live one keeps
    // its stated expiry so sharing a link never silently extends it.
    if (isTeamInviteExpired(team.inviteExpiresAt, this.now())) {
      const duration = Math.max(1, team.inviteExpiresAt - team.createdAt);
      team.inviteExpiresAt = this.now() + duration;
    }
    const code = secret();
    this.invitations.set(digest(code), { teamId: team.id, expires: team.inviteExpiresAt });
    this.save();
    return { code, teamId: team.id, expiresAt: team.inviteExpiresAt };
  }

  /** Whether a live (unexpired) invitation is persisted for this team. */
  activeInvitation(teamId: string): { active: boolean; expiresAt: number | null } {
    for (const invitation of this.invitations.values())
      if (invitation.teamId === teamId && !isTeamInviteExpired(invitation.expires, this.now()))
        return { active: true, expiresAt: invitation.expires };
    return { active: false, expiresAt: null };
  }

  hasInvitation(code: string): boolean {
    const invitation = this.invitations.get(digest(code));
    return !!invitation && !isTeamInviteExpired(invitation.expires, this.now());
  }

  members(teamId: string): TeamMember[] {
    this.getTeam(teamId);
    const ids = new Set(this.state.members[teamId] ?? []);
    return this.store
      .read()
      .previews.filter((device) => ids.has(device.id) && !device.revoked)
      .map((device) => ({
        id: device.id,
        label: device.label,
        teamId,
        joinMethod: "team" as const,
        workspaceId: device.target.workspaceId,
        scriptName: device.target.scriptName,
      }));
  }

  /**
   * Mint one device per team target. The caller presents one already-verified
   * identity. Team invitations stay valid until expiry so the next member can
   * reuse the same link; expiry and bans are enforced on every redeem.
   */
  redeemAll(
    code: string,
    identity: VerifiedIdentity,
    label?: string,
  ): { teamId: string; devices: TeamDevice[] } {
    const invitation = this.requireInvitation(code);
    const publicKey = identityKey(identity, "preview.enroll", code);
    const team = this.getTeam(invitation.teamId);
    this.requireNotBanned(team.id, publicKey);
    this.assertDeviceCapacity();
    const baseLabel = (label?.trim() || `${team.name} member`).slice(0, 80);
    const devices: TeamDevice[] = [];
    for (const target of team.targets) {
      devices.push(this.mintDevice(team.id, publicKey, baseLabel, target, team.streamSourceId));
    }
    this.save();
    return { teamId: team.id, devices };
  }

  kick(teamId: string, deviceId: string): void {
    const ids = new Set(this.state.members[teamId] ?? []);
    if (!ids.has(deviceId)) throw new Error(TEAM_JOIN_DENIED);
    this.revokeDevice(deviceId);
    ids.delete(deviceId);
    this.state.members[teamId] = [...ids];
    this.save();
  }

  /**
   * Ban is a two-step escalation. The first ban of an identity is team-scoped
   * (kick + denylist for that team only). Banning the same identity again — in
   * another team, or after it re-joined — escalates it to the host-wide denylist,
   * which blocks every team invite on this host.
   */
  ban(teamId: string, deviceId: string): void {
    this.getTeam(teamId);
    const publicKey = this.state.bindings.find(
      (item) => item.teamId === teamId && item.deviceId === deviceId,
    )?.publicKey;
    const repeat = !!publicKey && this.isBannedAnywhere(publicKey);
    this.kick(teamId, deviceId);
    if (!publicKey) return;
    if (repeat) {
      if (!this.state.hostBans.includes(publicKey)) this.state.hostBans.push(publicKey);
    } else if (!(this.state.bans[teamId] ?? []).includes(publicKey)) {
      this.state.bans[teamId] = [...(this.state.bans[teamId] ?? []), publicKey];
    }
    this.save();
  }

  /** True when the identity may not join any team on this host. */
  isHostBanned(publicKey: string): boolean {
    return this.state.hostBans.includes(publicKey);
  }

  /**
   * Bans resolved for display. With a `teamId` this returns that team's bans plus
   * every host-wide ban; without one it returns all team-scoped and host-wide bans.
   * `deviceId`/`label` are best-effort hints from the retained binding (revoked
   * devices stay in the pairing snapshot, so the label survives a ban).
   */
  listBans(teamId?: string): TeamBan[] {
    if (teamId) this.getTeam(teamId);
    const bans: TeamBan[] = [];
    const resolve = (publicKey: string, team?: string) => {
      const binding = this.state.bindings.find(
        (item) => item.publicKey === publicKey && (team ? item.teamId === team : true),
      );
      if (!binding) return {};
      const device = this.store.read().previews.find((item) => item.id === binding.deviceId);
      return {
        deviceId: binding.deviceId,
        ...(device?.label ? { label: device.label } : {}),
      };
    };
    const teams: Record<string, string[]> = teamId
      ? { [teamId]: this.state.bans[teamId] ?? [] }
      : this.state.bans;
    for (const [id, keys] of Object.entries(teams))
      for (const publicKey of keys)
        bans.push({ scope: "team", teamId: id, publicKey, ...resolve(publicKey, id) });
    for (const publicKey of this.state.hostBans)
      bans.push({ scope: "host", publicKey, ...resolve(publicKey) });
    return bans;
  }

  /**
   * The first ban of an identity is team-scoped; the second escalates it to the
   * host-wide denylist. Unban reverses exactly one scope: a team-scoped unban when
   * `teamId` is given, otherwise the host-wide ban. It never silently clears the
   * other scope, so an owner decides when an escalated identity is fully restored.
   */
  unban(teamId: string | undefined, publicKey: string): void {
    if (teamId) {
      this.getTeam(teamId);
      const keys = this.state.bans[teamId] ?? [];
      if (!keys.includes(publicKey)) throw new Error(TEAM_BAN_NOT_FOUND);
      this.state.bans[teamId] = keys.filter((key) => key !== publicKey);
    } else {
      if (!this.state.hostBans.includes(publicKey)) throw new Error(TEAM_BAN_NOT_FOUND);
      this.state.hostBans = this.state.hostBans.filter((key) => key !== publicKey);
    }
    this.save();
  }

  /**
   * Delete a team and revoke every member device immediately. Bindings are kept so
   * a former member stays barred from promotion; only the team record, membership,
   * team-scoped bans and its invitation are removed.
   */
  deleteTeam(teamId: string): void {
    this.getTeam(teamId);
    for (const deviceId of this.state.members[teamId] ?? []) {
      try {
        this.revokeDevice(deviceId);
      } catch {
        // A missing or already-revoked device must not block team deletion.
      }
    }
    delete this.state.members[teamId];
    delete this.state.bans[teamId];
    this.state.teams = this.state.teams.filter((item) => item.id !== teamId);
    for (const [key, invitation] of this.invitations)
      if (invitation.teamId === teamId) this.invitations.delete(key);
    this.save();
    this.downloads.set(teamId, false);
  }

  /** Promotion guard: true when this identity key joined via any team. */
  isTeamIdentity(publicKey: string): boolean {
    return this.state.bindings.some((binding) => binding.publicKey === publicKey);
  }

  assertNotTeamIdentity(publicKey: string): void {
    if (this.isTeamIdentity(publicKey)) throw new Error(TEAM_MEMBER_PROMOTION_DENIED);
  }

  /** Redeem guard for a single-user invitation: a host-wide ban blocks it too. */
  assertNotHostBanned(publicKey: string): void {
    if (this.isHostBanned(publicKey)) throw new Error(TEAM_JOIN_DENIED);
  }

  private isBanned(publicKey: string, teamId: string): boolean {
    return (
      this.state.hostBans.includes(publicKey) || (this.state.bans[teamId] ?? []).includes(publicKey)
    );
  }

  /** True when the identity is already denylisted for any team or host-wide. */
  private isBannedAnywhere(publicKey: string): boolean {
    return (
      this.state.hostBans.includes(publicKey) ||
      Object.values(this.state.bans).some((keys) => keys.includes(publicKey))
    );
  }

  private requireInvitation(code: string): { teamId: string; expires: number } {
    const invitation = this.invitations.get(digest(code));
    if (!invitation || isTeamInviteExpired(invitation.expires, this.now())) {
      if (invitation) this.invitations.delete(digest(code));
      throw new Error(TEAM_INVITE_EXPIRED);
    }
    return invitation;
  }

  private requireNotBanned(teamId: string, publicKey: string): void {
    if (this.isBanned(publicKey, teamId)) throw new Error(TEAM_JOIN_DENIED);
  }

  private mintDevice(
    teamId: string,
    publicKey: string,
    label: string,
    target: PreviewTarget,
    streamSourceId?: string,
  ): TeamDevice {
    const credential = secret();
    const device = {
      id: randomUUID(),
      label,
      target: { ...target },
      hash: digest(credential),
      launchPolicy: "start-or-attach" as const,
      // The team's one chosen source, granted to every member. A team created
      // before this field existed has none, and its members stay view-only in
      // Amble rather than being guessed a source.
      ...(streamSourceId
        ? { streamScope: { sourceId: streamSourceId, grant: "view" as const } }
        : {}),
      ...(this.downloads.allows(teamId) ? { allowBuildDownloads: true as const } : {}),
      revoked: false,
      pairedBy: pairingComputerLabel(),
      pairedAt: this.now(),
    };
    this.store.transaction(
      (state) => {
        state.previews.push(device);
        state.links.push({ family: "preview" as const, grantId: device.id, publicKey });
      },
      { keepsAccess: true },
    );
    const ids = new Set(this.state.members[teamId] ?? []);
    ids.add(device.id);
    this.state.members[teamId] = [...ids];
    if (
      !this.state.bindings.some(
        (binding) => binding.publicKey === publicKey && binding.teamId === teamId,
      )
    ) {
      this.state.bindings.push({ publicKey, teamId, deviceId: device.id });
    }
    return { credential, id: device.id, label: device.label, target: { ...target } };
  }

  private revokeDevice(deviceId: string): void {
    // Fail closed in memory and end active connections even if persistence fails.
    try {
      this.store.transaction((state) => {
        const device = state.previews.find((item) => item.id === deviceId);
        if (!device) throw new Error(TEAM_JOIN_DENIED);
        device.revoked = true;
      });
    } finally {
      this.onRevoke(deviceId);
    }
  }

  private pruneExpiredInvitations(): void {
    for (const [key, invitation] of this.invitations) {
      if (isTeamInviteExpired(invitation.expires, this.now())) this.invitations.delete(key);
    }
  }

  private load(): TeamFile {
    if (!existsSync(this.file)) return emptyFile();
    try {
      const parsed = TeamFileSchema.parse(JSON.parse(readFileSync(this.file, "utf8")));
      const now = this.now();
      // Drop invitations that expired while the host was down, and migrate the file
      // to the v2 shape so the next save persists the current schema.
      return {
        ...parsed,
        version: 2,
        invitations: parsed.invitations.filter(
          (record) => !isTeamInviteExpired(record.expires, now),
        ),
      };
    } catch {
      throw new Error("TEAM_STORAGE_DENIED");
    }
  }

  private save(): void {
    this.pruneExpiredInvitations();
    this.state.version = 2;
    this.state.invitations = [...this.invitations].map(([hash, invitation]) => ({
      hash,
      teamId: invitation.teamId,
      expires: invitation.expires,
    }));
    const encoded = JSON.stringify(TeamFileSchema.parse(this.state));
    mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.tmp`;
    writeFileSync(tmp, encoded, { mode: 0o600 });
    chmodSync(tmp, 0o600);
    renameSync(tmp, this.file);
  }
}
