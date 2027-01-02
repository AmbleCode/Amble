/**
 * Team sharing between a shared computer and a teammate (ADR-0420). The app says "Team"; `team`
 * alone already names Share app groups (`team-access.ts`).
 *
 * Two separate surfaces:
 *  1. Owner session RPC (`team.member_access.*`): who may reach this computer. Owner only.
 *  2. Door frames (`amble.team-member.*`): a teammate on the encrypted LAN or relay admission
 *     door. They never become a daemon session.
 *
 * An older computer has neither: it refuses the frames and does not announce `teamMemberAccess`.
 */
import { z } from "zod";
import { OwnerLanOfferSchema } from "./owner-lan.js";
import { RemoteOfferSchema } from "./remote-access.js";

export const TEAM_MEMBER_FRAME_PREFIX = "amble.team-member.";
export const TEAM_COMPUTER_LINK_PREFIX = "amble://team-computer#";

const id = z.string().min(1).max(200);
const uuid = z.string().uuid();
const hex64 = z.string().regex(/^[a-f0-9]{64}$/);

export const TeamChatLevelSchema = z.enum(["off", "read", "send"]);
export type TeamChatLevel = z.infer<typeof TeamChatLevelSchema>;

export const TeamMemberChatsSchema = z.object({
  level: TeamChatLevelSchema,
  projectIds: z.array(id).max(256),
  chatIds: z.array(id).max(256),
});
export type TeamMemberChats = z.infer<typeof TeamMemberChatsSchema>;

export const TeamProofContextSchema = z.strictObject({
  purpose: z.literal("team-member-admission"),
  hostId: id,
  daemonPublicKeyB64: z.string().min(1).max(64),
  orgId: uuid,
  challenge: hex64,
});
export type TeamProofContext = z.infer<typeof TeamProofContextSchema>;

// ---------------------------------------------------------------------------
// Owner session RPC
// ---------------------------------------------------------------------------

export const TeamMemberAccessCommandSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("get") }),
  z.object({
    kind: z.literal("link"),
    orgId: uuid,
    /** The owner's own account. The computer stops admitting anyone once it leaves the team. */
    ownerId: uuid.optional(),
  }),
  z.object({ kind: z.literal("unlink") }),
  z.object({
    kind: z.literal("set"),
    accountId: uuid,
    label: z.string().trim().min(1).max(160),
    chats: TeamMemberChatsSchema,
    /** Which membership the owner saw. A person who leaves and rejoins gets a new one. */
    memberRef: uuid.optional(),
    /** The revision the owner was looking at; null for a new person. */
    revision: z.number().int().positive().nullable(),
  }),
  z.object({ kind: z.literal("revoke"), accountId: uuid }),
]);
export type TeamMemberAccessCommand = z.infer<typeof TeamMemberAccessCommandSchema>;

export const TeamMemberAccessStateSchema = z.object({
  orgId: uuid.nullable(),
  people: z.array(
    z.object({
      accountId: uuid,
      memberRef: uuid.optional(),
      label: z.string(),
      revision: z.number().int().positive(),
      chats: TeamMemberChatsSchema,
    }),
  ),
  activity: z.array(
    z.object({
      at: z.number(),
      accountId: z.string().nullable(),
      action: z.string(),
      resource: z.string(),
    }),
  ),
  /** What a teammate pastes to find this computer. It holds no credential. */
  computerLink: z.string().nullable(),
});
export type TeamMemberAccessState = z.infer<typeof TeamMemberAccessStateSchema>;

export const TeamMemberAccessRequestMessageSchema = z.object({
  type: z.literal("team.member_access.request"),
  requestId: z.string(),
  command: TeamMemberAccessCommandSchema,
});

export const TeamMemberAccessResponseMessageSchema = z.object({
  type: z.literal("team.member_access.response"),
  payload: z.object({
    requestId: z.string(),
    state: TeamMemberAccessStateSchema.nullable(),
    error: z.string().nullable(),
  }),
});

// ---------------------------------------------------------------------------
// Computer link
// ---------------------------------------------------------------------------

export const TeamComputerLinkSchema = z
  .strictObject({
    label: z.string().max(160),
    relay: RemoteOfferSchema.optional(),
    lan: OwnerLanOfferSchema.optional(),
  })
  .refine((link) => link.relay !== undefined || link.lan !== undefined)
  // Both routes must reach the same computer. Otherwise a crafted link could connect the app to one
  // computer while the proof it asks for admits its sender to another.
  .refine(
    ({ lan, relay }) =>
      !lan ||
      !relay ||
      (lan.serverId === relay.serverId && lan.daemonPublicKeyB64 === relay.daemonPublicKeyB64),
  );
export type TeamComputerLink = z.infer<typeof TeamComputerLinkSchema>;

export function encodeTeamComputerLink(link: TeamComputerLink): string {
  return TEAM_COMPUTER_LINK_PREFIX + encodeURIComponent(JSON.stringify(link));
}

export function decodeTeamComputerLink(value: string): TeamComputerLink {
  const text = value.trim();
  try {
    if (!text.startsWith(TEAM_COMPUTER_LINK_PREFIX) || text.length > 4096) throw new Error();
    return TeamComputerLinkSchema.parse(
      JSON.parse(decodeURIComponent(text.slice(TEAM_COMPUTER_LINK_PREFIX.length))),
    );
  } catch {
    throw new Error("TEAM_COMPUTER_LINK_INVALID");
  }
}

// ---------------------------------------------------------------------------
// Invite link
// ---------------------------------------------------------------------------

/** The fragment key of an invite link: `#member=<this>`. It never reaches a web server. */
export const TEAM_INVITE_FRAGMENT_KEY = "member";

/**
 * One link for one person: the single-use team code, and where to find the computer it was made
 * from. The code lets the account service decide who may join; the computer part grants nothing.
 */
export const TeamInviteLinkSchema = z.strictObject({
  code: uuid,
  computer: TeamComputerLinkSchema.optional(),
});
export type TeamInviteLink = z.infer<typeof TeamInviteLinkSchema>;

/** The value after `member=`: base64url of UTF-8 JSON, safe inside a URL fragment. */
export function encodeTeamInvite(invite: TeamInviteLink): string {
  const bytes = new TextEncoder().encode(JSON.stringify(TeamInviteLinkSchema.parse(invite)));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function decodeTeamInvite(value: string): TeamInviteLink {
  try {
    if (value.length > 8000 || !/^[A-Za-z0-9_-]+$/.test(value)) throw new Error();
    const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
    return TeamInviteLinkSchema.parse(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    throw new Error("TEAM_INVITE_LINK_INVALID");
  }
}

// ---------------------------------------------------------------------------
// Door frames
// ---------------------------------------------------------------------------

/** From a teammate's app. Strict: no frame names an account, role or switch. */
export const TeamMemberGuestFrameSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("amble.team-member.hello"), v: z.literal(1) }),
  z.strictObject({
    type: z.literal("amble.team-member.prove"),
    context: TeamProofContextSchema,
    proof: hex64,
  }),
  /** Asks for a new challenge, so the lease can be renewed before it ends. */
  z.strictObject({ type: z.literal("amble.team-member.renew") }),
  z.strictObject({ type: z.literal("amble.team-member.open"), chatId: id }),
]);
export type TeamMemberGuestFrame = z.infer<typeof TeamMemberGuestFrameSchema>;

export const TeamMemberChatSchema = z.object({
  chatId: id,
  title: z.string(),
  projectName: z.string(),
  level: z.enum(["read", "send"]),
});
export type TeamMemberChat = z.infer<typeof TeamMemberChatSchema>;

export const TeamMemberHostFrameSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("amble.team-member.challenge"), context: TeamProofContextSchema }),
  z.object({ type: z.literal("amble.team-member.ready"), chats: z.array(TeamMemberChatSchema) }),
  /** A shared-chat invitation that works only while this connection's access lasts. */
  z.object({ type: z.literal("amble.team-member.opened"), chatId: id, invitation: z.string() }),
  z.object({ type: z.literal("amble.team-member.refused"), chatId: id, code: z.string() }),
  z.object({ type: z.literal("amble.team-member.closed"), code: z.string() }),
]);
export type TeamMemberHostFrame = z.infer<typeof TeamMemberHostFrameSchema>;
