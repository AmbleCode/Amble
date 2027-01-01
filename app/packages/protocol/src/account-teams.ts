import { z } from "zod";

const id = z.string().uuid();
const name = z.string().trim().min(1).max(160);
export const PeopleWorkspaceSchema = z.strictObject({
  hostId: z.string().min(1).max(200),
  workspaceId: z.string().min(1).max(200),
  name,
});
const teamRevision = { teamId: id, revision: z.number().int().nonnegative().max(2147483647) };
export const PeopleCommandSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("list"), teamId: id.nullable() }),
  z.strictObject({ kind: z.literal("createTeam"), teamId: id, name, displayName: name }),
  z.strictObject({ kind: z.literal("join"), code: id, displayName: name }),
  z.strictObject({ kind: z.literal("invite"), ...teamRevision, inviteId: id }),
  z.strictObject({ kind: z.literal("revokeInvites"), ...teamRevision }),
  z.strictObject({ kind: z.literal("removeMember"), ...teamRevision, memberId: id }),
  z.strictObject({ kind: z.literal("leave"), ...teamRevision }),
  z.strictObject({
    kind: z.literal("addTask"),
    ...teamRevision,
    taskId: id,
    title: name,
    description: z.string().max(4096),
    criteria: z.array(name).max(30),
    assigneeId: id,
    workspace: PeopleWorkspaceSchema,
  }),
  z.strictObject({
    kind: z.literal("progress"),
    ...teamRevision,
    taskId: id,
    status: z.enum(["working", "returned", "declined"]),
    result: z.string().max(8192),
  }),
  z.strictObject({
    kind: z.literal("review"),
    ...teamRevision,
    taskId: id,
    status: z.enum(["accepted", "open", "canceled"]),
  }),
]);
export const PeopleRequestSchema = z.strictObject({ userId: id, command: PeopleCommandSchema });
export const PeopleMemberSchema = z.strictObject({ userId: id, name });
export const PeopleTaskSchema = z.strictObject({
  id,
  senderId: id,
  assigneeId: id,
  title: name,
  description: z.string().max(4096),
  criteria: z.array(name).max(30),
  workspace: PeopleWorkspaceSchema,
  status: z.enum(["open", "working", "returned", "accepted", "declined", "canceled"]),
  result: z.string().max(8192),
});
export const PeopleTeamSummarySchema = z.strictObject({ id, name, ownerId: id });
export const PeopleBoardSchema = PeopleTeamSummarySchema.extend({
  revision: z.number().int().nonnegative().max(2147483647),
  // A Team can be larger than the plugin's own teams were.
  members: z.array(PeopleMemberSchema).max(1000),
  tasks: z.array(PeopleTaskSchema).max(100),
});
export const PeopleResponseSchema = z.strictObject({
  userId: id,
  teams: z.array(PeopleTeamSummarySchema).max(20),
  board: PeopleBoardSchema.nullable(),
  invite: z.strictObject({ code: id, expiresAt: z.string().datetime({ offset: true }) }).nullable(),
});
export type PeopleCommand = z.infer<typeof PeopleCommandSchema>;
export type PeopleRequest = z.infer<typeof PeopleRequestSchema>;
export type PeopleResponse = z.infer<typeof PeopleResponseSchema>;
export type PeopleBoard = z.infer<typeof PeopleBoardSchema>;
export type PeopleTask = z.infer<typeof PeopleTaskSchema>;
export type PeopleWorkspace = z.infer<typeof PeopleWorkspaceSchema>;

export const PEOPLE_CODES = [
  "ACCOUNT_AUTH_REQUIRED",
  "TEAMS_PEOPLE_INVALID",
  "TEAMS_PEOPLE_DENIED",
  "TEAMS_PEOPLE_STALE",
  "TEAMS_PEOPLE_LIMIT",
  "TEAMS_PEOPLE_INVITE_INVALID",
  "TEAMS_PEOPLE_UNAVAILABLE",
] as const;

/** Only exact diagnostic codes survive transport; never retain backend error bodies. */
export function peopleFailure(error: unknown): Error {
  const message = error instanceof Error ? error.message : "";
  return new Error(PEOPLE_CODES.find((code) => message === code) ?? "TEAMS_PEOPLE_UNAVAILABLE");
}
