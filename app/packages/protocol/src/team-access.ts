import { z } from "zod";
import { TEAM_VIEWER_V1_KINDS } from "./amble-wire-names.js";
import { PreviewTargetSchema } from "./client-preview.js";

/**
 * Teams under User (app-preview) access.
 *
 * Compatibility: team fields are additive and optional on every wire shape an old
 * client parses. Old single-user `{ code, offer }` invitations keep parsing; team
 * invites carry `teamId`/`expiresAt` alongside, which old readers ignore. New code
 * never requires a team field when reading. Ban listing, unban and delete are new
 * owner-only request shapes; they add no field to existing team or invitation reads.
 */

export const TEAM_NAME_MAX = 80;
export const TEAM_INVITE_EXPIRY_MAX_MS = 30 * 24 * 60 * 60 * 1000;
export const TEAM_EXPIRY_PRESETS = {
  "1h": 60 * 60 * 1000,
  "24h": 24 * 60 * 60 * 1000,
  "7d": 7 * 24 * 60 * 60 * 1000,
} as const;

export const TEAM_INVITE_EXPIRED = "TEAM_INVITE_EXPIRED";
export const TEAM_JOIN_DENIED = "TEAM_JOIN_DENIED";
export const TEAM_MEMBER_PROMOTION_DENIED = "TEAM_MEMBER_PROMOTION_DENIED";
export const TEAM_BAN_NOT_FOUND = "TEAM_BAN_NOT_FOUND";

export const TeamExpiryPresetSchema = z.enum(["1h", "24h", "7d", "custom"]);
export type TeamExpiryPreset = z.infer<typeof TeamExpiryPresetSchema>;

export const TeamSchema = z
  .object({
    id: z.string().min(1).max(128),
    name: z.string().trim().min(1).max(TEAM_NAME_MAX),
    createdBy: z.string().max(128).optional(),
    createdAt: z.number().int().nonnegative(),
    inviteExpiresAt: z.number().int().positive(),
    targets: z.array(PreviewTargetSchema).min(1).max(32),
    /**
     * The single stream source every member of this team may use, chosen by the
     * owner when the team was created. One team, one source: a team grant mints
     * a device per member, so a per-member choice would make "remove access"
     * ambiguous.
     *
     * Added in 0.1.5. Optional on the wire so a client that predates it still
     * parses a team created earlier, but required from 0.1.5 onward when
     * creating a development/mixed team: a team with no source cannot use the
     * existing desktop-stream route. Negotiated local-build-only teams use the
     * separate private rendered-app route and do not need a desktop source.
     */
    streamSourceId: z.string().min(1).max(200).optional(),
  })
  .strict();
export type Team = z.infer<typeof TeamSchema>;

export const TeamListSchema = z.array(TeamSchema).max(32);
export type TeamList = z.infer<typeof TeamListSchema>;

const TeamCreateFields = {
  name: z.string().trim().min(1).max(TEAM_NAME_MAX),
  expiresInMs: z.number().int().positive().max(TEAM_INVITE_EXPIRY_MAX_MS),
  createdBy: z.string().max(128).optional(),
  // Owner-only opt-in. The host validates every exact target and ready package;
  // viewing, team membership or a client-supplied flag is never grant authority.
  allowBuildDownloads: z.literal(true).optional(),
};
const StreamSourceId = z.string().min(1).max(200);
const PublishedBuildTarget = PreviewTargetSchema.extend({
  scriptName: z.string().regex(/^amble-local-publish:[a-z0-9][a-z0-9_-]{0,63}$/),
});

/** Server input; expiry is a duration. Optional beta.74 features require host negotiation. */
export const TeamCreateRequestSchema = z.union([
  z
    .object({
      ...TeamCreateFields,
      targets: z.array(PreviewTargetSchema).min(1).max(32),
      // Development and mixed teams retain their explicit live desktop source.
      streamSourceId: StreamSourceId,
    })
    .strict(),
  z
    .object({
      ...TeamCreateFields,
      targets: z.array(PublishedBuildTarget).min(1).max(32),
      // Structural eligibility only: the host must still verify configured apps.
      streamSourceId: StreamSourceId.optional(),
    })
    .strict(),
]);
export type TeamCreateRequest = z.infer<typeof TeamCreateRequestSchema>;

/** Wire payload minted for a team invite. `expiresAt` is an epoch-ms instant. */
export const TeamInvitationSchema = z
  .object({
    code: z.string().min(1).max(128),
    teamId: z.string().min(1).max(128),
    expiresAt: z.number().int().positive(),
  })
  .strict();
export type TeamInvitation = z.infer<typeof TeamInvitationSchema>;

export const TeamLinkPayloadSchema = z
  .object({
    v: z.literal(1),
    kind: z.enum(TEAM_VIEWER_V1_KINDS),
    code: z.string().min(1).max(128),
    teamId: z.string().min(1).max(128),
    expiresAt: z.number().int().positive(),
  })
  .strict();
export type TeamLinkPayload = z.infer<typeof TeamLinkPayloadSchema>;

export const TeamJoinMethodSchema = z.literal("team");
export type TeamJoinMethod = z.infer<typeof TeamJoinMethodSchema>;

export const TeamMemberSchema = z
  .object({
    id: z.string().min(1).max(128),
    label: z.string().max(TEAM_NAME_MAX),
    teamId: z.string().min(1).max(128),
    joinMethod: TeamJoinMethodSchema,
    workspaceId: z.string().min(1).max(200),
    scriptName: z.string().min(1).max(200),
  })
  .strict();
export type TeamMember = z.infer<typeof TeamMemberSchema>;

export const TeamKickRequestSchema = z
  .object({
    teamId: z.string().min(1).max(128),
    deviceId: z.string().min(1).max(128),
  })
  .strict();
export type TeamKickRequest = z.infer<typeof TeamKickRequestSchema>;

export const TeamBanRequestSchema = z
  .object({
    teamId: z.string().min(1).max(128),
    deviceId: z.string().min(1).max(128),
  })
  .strict();
export type TeamBanRequest = z.infer<typeof TeamBanRequestSchema>;

/**
 * A resolved ban. Team bans carry the `teamId` they apply to; a host-wide ban
 * (`scope: "host"`, the escalation of a repeat team ban) blocks every team.
 * `deviceId`/`label` are display hints resolved from the revoked device record.
 */
export const TeamBanScopeSchema = z.enum(["team", "host"]);
export type TeamBanScope = z.infer<typeof TeamBanScopeSchema>;

export const TeamBanSchema = z
  .object({
    scope: TeamBanScopeSchema,
    teamId: z.string().min(1).max(128).optional(),
    publicKey: z.string().min(1).max(200),
    deviceId: z.string().min(1).max(128).optional(),
    label: z.string().max(TEAM_NAME_MAX).optional(),
  })
  .strict();
export type TeamBan = z.infer<typeof TeamBanSchema>;

export const TeamBanListSchema = z.object({ bans: z.array(TeamBanSchema).max(512) }).strict();
export type TeamBanList = z.infer<typeof TeamBanListSchema>;

/** Unban one identity. A `teamId` lifts a team-scoped ban; omitting it lifts a host-wide ban. */
export const TeamUnbanRequestSchema = z
  .object({
    teamId: z.string().min(1).max(128).optional(),
    publicKey: z.string().min(1).max(200),
  })
  .strict();
export type TeamUnbanRequest = z.infer<typeof TeamUnbanRequestSchema>;

export const TeamDeleteRequestSchema = z.object({ teamId: z.string().min(1).max(128) }).strict();
export type TeamDeleteRequest = z.infer<typeof TeamDeleteRequestSchema>;

/** Expiry is honored by comparing instants; equality counts as expired (fail closed). */
export function isTeamInviteExpired(expiresAt: number, now: number = Date.now()): boolean {
  return !Number.isFinite(expiresAt) || now >= expiresAt;
}

export function teamInviteExpiryFromNow(expiresInMs: number, now: number = Date.now()): number {
  return now + expiresInMs;
}
