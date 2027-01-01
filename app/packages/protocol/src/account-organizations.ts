/**
 * Teams: people, invitations, roles and removal on the Amble account service. The app says
 * "Team"; code and storage say "organization" because `team` already names Share app groups.
 *
 * Membership grants no access to any computer, project, chat, app or Bot. Nothing here is a
 * daemon message.
 *
 * Requests are strict. Responses ignore unknown fields so the service can add some later
 * without breaking an installed app.
 */
import { z } from "zod";

export const ORGANIZATION_NAME_MAX = 80;
export const ORGANIZATION_PERSON_NAME_MAX = 160;

const id = z.string().uuid();
const teamName = z.string().trim().min(1).max(ORGANIZATION_NAME_MAX);
const personName = z.string().trim().min(1).max(ORGANIZATION_PERSON_NAME_MAX);
const revision = z.number().int().nonnegative().max(2147483647);
const current = { orgId: id, revision };

export const OrganizationRoleSchema = z.enum(["owner", "admin", "member"]);
export const OrganizationInviteRoleSchema = z.enum(["admin", "member"]);

export const OrganizationCommandSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("list"), orgId: id.nullable() }),
  z.strictObject({
    kind: z.literal("create"),
    orgId: id,
    name: teamName,
    displayName: personName,
  }),
  z.strictObject({ kind: z.literal("join"), code: id, displayName: personName }),
  z.strictObject({ kind: z.literal("rename"), ...current, name: teamName }),
  z.strictObject({
    kind: z.literal("invite"),
    ...current,
    inviteId: id,
    /** Made by the inviting client. The service keeps only its hash and never returns it. */
    code: id,
    role: OrganizationInviteRoleSchema,
    /** Null makes a code for whoever accepts it first; the service limits it to members. */
    email: z.string().trim().email().max(254).nullable(),
  }),
  z.strictObject({ kind: z.literal("cancelInvite"), ...current, inviteId: id }),
  z.strictObject({
    kind: z.literal("setRole"),
    ...current,
    memberId: id,
    role: OrganizationRoleSchema,
  }),
  z.strictObject({ kind: z.literal("removeMember"), ...current, memberId: id }),
  z.strictObject({ kind: z.literal("leave"), ...current }),
  z.strictObject({ kind: z.literal("delete"), ...current }),
  z.strictObject({ kind: z.literal("useMyPlan"), ...current }),
]);

export const OrganizationRequestSchema = z.strictObject({
  userId: id,
  command: OrganizationCommandSchema,
});

export const OrganizationSummarySchema = z.object({
  id,
  name: teamName,
  role: OrganizationRoleSchema,
});

export const OrganizationSchema = OrganizationSummarySchema.extend({
  revision,
  /** `used` counts members and invitations still open. `limit` is 0 without a paid plan. */
  seats: z.object({
    limit: z.number().int().nonnegative(),
    used: z.number().int().nonnegative(),
  }),
  billedToMe: z.boolean(),
  members: z
    .array(
      z.object({
        userId: id,
        /** This membership. Leaving and rejoining makes a new one. */
        memberRef: id.optional(),
        name: personName,
        role: OrganizationRoleSchema,
        /** Shown to owners and admins only, so two people with one name can be told apart. */
        email: z.string().max(320).nullable().optional(),
        /** The invitation this person joined with, shown to owners and admins only. */
        inviteId: id.nullable().optional(),
      }),
    )
    .max(1000),
  invites: z
    .array(
      z.object({
        id,
        email: z.string().max(254).nullable(),
        role: OrganizationInviteRoleSchema,
        expiresAt: z.string().datetime({ offset: true }),
      }),
    )
    .max(1000),
});

export const OrganizationResponseSchema = z.object({
  userId: id,
  organizations: z.array(OrganizationSummarySchema).max(20),
  organization: OrganizationSchema.nullable(),
});

export type OrganizationRole = z.infer<typeof OrganizationRoleSchema>;
export type OrganizationInviteRole = z.infer<typeof OrganizationInviteRoleSchema>;
export type OrganizationCommand = z.infer<typeof OrganizationCommandSchema>;
export type OrganizationRequest = z.infer<typeof OrganizationRequestSchema>;
export type OrganizationResponse = z.infer<typeof OrganizationResponseSchema>;
export type Organization = z.infer<typeof OrganizationSchema>;

export const ORGANIZATION_CODES = [
  "ACCOUNT_AUTH_REQUIRED",
  "ORG_INVALID",
  "ORG_DENIED",
  "ORG_STALE",
  "ORG_LIMIT",
  "ORG_INVITE_INVALID",
  "ORG_PLAN_REQUIRED",
  "ORG_PLAN_IN_USE",
  "ORG_SEATS_FULL",
  "ORG_LAST_OWNER",
  "ORG_ALREADY_MEMBER",
  "ORG_UNAVAILABLE",
] as const;
export type OrganizationCode = (typeof ORGANIZATION_CODES)[number];

/** Only exact diagnostic codes survive transport; never retain backend error bodies. */
export function organizationFailure(error: unknown): Error {
  const message = error instanceof Error ? error.message : "";
  return new Error(ORGANIZATION_CODES.find((code) => message === code) ?? "ORG_UNAVAILABLE");
}
