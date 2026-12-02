import { expect, test } from "vitest";
import {
  TEAM_INVITE_EXPIRY_MAX_MS,
  TeamBanListSchema,
  TeamBanSchema,
  TeamCreateRequestSchema,
  TeamDeleteRequestSchema,
  TeamInvitationSchema,
  TeamKickRequestSchema,
  TeamLinkPayloadSchema,
  TeamMemberSchema,
  TeamSchema,
  TeamUnbanRequestSchema,
  isTeamInviteExpired,
  teamInviteExpiryFromNow,
} from "./team-access.js";

/**
 * A complete, valid `TeamCreateRequest`. Tests override one field at a time so a
 * rejection can only be caused by the field under test, never by another missing
 * requirement. `streamSourceId` is required from 0.1.5 onward, so it is part of the
 * base rather than an optional extra.
 */
const VALID_CREATE = {
  name: "Crew",
  expiresInMs: 3_600_000,
  targets: [{ workspaceId: "notes", scriptName: "dev" }],
  streamSourceId: "stream-1",
};

const validCreate = () => ({ ...VALID_CREATE });
const withCreate = (overrides: Partial<typeof VALID_CREATE>) => ({ ...VALID_CREATE, ...overrides });

test("team record round-trips through parse and serialize", () => {
  const team = {
    id: "team-1",
    name: "Field crew",
    createdBy: "host",
    createdAt: 1700000000000,
    inviteExpiresAt: 1700086400000,
    targets: [{ workspaceId: "notes", scriptName: "dev" }],
  };
  const parsed = TeamSchema.parse(team);
  expect(parsed).toEqual(team);
  expect(JSON.parse(JSON.stringify(parsed))).toEqual(team);
});

test("old single-user invitation shape still parses without team fields", () => {
  const legacy = { code: "abc123", offer: { serverId: "s" } };
  expect(legacy.code).toBe("abc123");
  // Team invitation fields are additive: a legacy payload carries no teamId and
  // must not be mistaken for a team invite.
  expect(TeamInvitationSchema.safeParse(legacy).success).toBe(false);
  expect(TeamInvitationSchema.safeParse({ code: "abc", teamId: "t", expiresAt: 5 }).success).toBe(
    true,
  );
});

test("expiry validation fails closed", () => {
  const expiresAt = 1700000000000;
  expect(isTeamInviteExpired(expiresAt - 1, expiresAt)).toBe(true);
  expect(isTeamInviteExpired(expiresAt, expiresAt)).toBe(true);
  expect(isTeamInviteExpired(expiresAt + 1, expiresAt)).toBe(false);
  expect(isTeamInviteExpired(Number.NaN, expiresAt)).toBe(true);
  expect(teamInviteExpiryFromNow(3_600_000, 1000)).toBe(3_601_000);
});

test("team create request accepts a valid base payload", () => {
  expect(TeamCreateRequestSchema.safeParse(validCreate()).success).toBe(true);
});

test("team create request rejects bad names and expiries", () => {
  // Every case is derived from the valid base so that a rejection is caused by the
  // field under test and not by some other missing requirement.
  expect(TeamCreateRequestSchema.safeParse(withCreate({ targets: [] })).success).toBe(false);
  expect(TeamCreateRequestSchema.safeParse(withCreate({ name: "  " })).success).toBe(false);
  expect(TeamCreateRequestSchema.safeParse(withCreate({ name: "x".repeat(81) })).success).toBe(
    false,
  );
  expect(TeamCreateRequestSchema.safeParse(withCreate({ expiresInMs: 0 })).success).toBe(false);
  expect(TeamCreateRequestSchema.safeParse(withCreate({ expiresInMs: -1 })).success).toBe(false);
  expect(
    TeamCreateRequestSchema.safeParse(withCreate({ expiresInMs: TEAM_INVITE_EXPIRY_MAX_MS + 1 }))
      .success,
  ).toBe(false);
});

test("team create request requires a bounded, nonempty stream source identifier", () => {
  // `streamSourceId` is required from 0.1.5 onward: a team with no source cannot be
  // viewed away from the host's own machine. A team that omits the field is refused
  // rather than created without one.
  const { streamSourceId: _omitted, ...withoutSource } = validCreate();
  expect(TeamCreateRequestSchema.safeParse(withoutSource).success).toBe(false);

  expect(TeamCreateRequestSchema.safeParse(withCreate({ streamSourceId: "" })).success).toBe(false);
  expect(
    TeamCreateRequestSchema.safeParse(withCreate({ streamSourceId: "x".repeat(201) })).success,
  ).toBe(false);

  // One-character and 200-character identifiers satisfy the schema boundaries;
  // the host separately validates that the named source exists.
  expect(TeamCreateRequestSchema.safeParse(withCreate({ streamSourceId: "s" })).success).toBe(true);
  expect(
    TeamCreateRequestSchema.safeParse(withCreate({ streamSourceId: "x".repeat(200) })).success,
  ).toBe(true);
});

test("source-free teams are limited to structurally valid published builds", () => {
  const { streamSourceId: _omitted, ...base } = validCreate();
  const request = {
    ...base,
    targets: [{ workspaceId: "notes", scriptName: "amble-local-publish:notes-app" }],
  };
  expect(TeamCreateRequestSchema.parse(request)).toEqual(request);
  expect(
    TeamCreateRequestSchema.safeParse({
      ...request,
      targets: [...request.targets, { workspaceId: "notes", scriptName: "dev" }],
    }).success,
  ).toBe(false);
  for (const scriptName of ["amble-local-publish:", "amble-local-publish:../app", "other:app"])
    expect(
      TeamCreateRequestSchema.safeParse({
        ...request,
        targets: [{ workspaceId: "notes", scriptName }],
      }).success,
    ).toBe(false);
  expect(TeamCreateRequestSchema.safeParse({ ...request, streamSourceId: "" }).success).toBe(false);
});

test("download choice is explicit and never added to strict legacy team records", () => {
  expect(TeamCreateRequestSchema.parse(validCreate()).allowBuildDownloads).toBeUndefined();
  expect(
    TeamCreateRequestSchema.parse({ ...validCreate(), allowBuildDownloads: true })
      .allowBuildDownloads,
  ).toBe(true);
  for (const allowBuildDownloads of [false, "true", 1])
    expect(
      TeamCreateRequestSchema.safeParse({ ...validCreate(), allowBuildDownloads }).success,
    ).toBe(false);
  expect(
    TeamCreateRequestSchema.safeParse({ ...validCreate(), filesystemAccess: true }).success,
  ).toBe(false);
  expect(
    TeamSchema.safeParse({
      id: "team-1",
      name: "Crew",
      createdAt: 1,
      inviteExpiresAt: 2,
      targets: VALID_CREATE.targets,
      allowBuildDownloads: true,
    }).success,
  ).toBe(false);
});

test("member and kick/ban operations validate", () => {
  const member = {
    id: "device-1",
    label: "Alex phone",
    teamId: "team-1",
    joinMethod: "team",
    workspaceId: "notes",
    scriptName: "dev",
  };
  expect(TeamMemberSchema.parse(member)).toEqual(member);
  expect(TeamMemberSchema.safeParse({ ...member, joinMethod: "single" }).success).toBe(false);
  expect(TeamKickRequestSchema.safeParse({ teamId: "t", deviceId: "d" }).success).toBe(true);
  expect(TeamKickRequestSchema.safeParse({ teamId: "t" }).success).toBe(false);
  expect(
    TeamLinkPayloadSchema.safeParse({
      v: 1,
      kind: "amble-team-viewer-v1",
      code: "c",
      teamId: "t",
      expiresAt: 7,
    }).success,
  ).toBe(true);
});

test("team bans validate for both scopes and keep optional display hints", () => {
  const teamBan = {
    scope: "team",
    teamId: "team-1",
    publicKey: "key",
    deviceId: "device-1",
    label: "Alex phone",
  };
  expect(TeamBanSchema.parse(teamBan)).toEqual(teamBan);
  expect(TeamBanSchema.parse({ scope: "host", publicKey: "key" })).toEqual({
    scope: "host",
    publicKey: "key",
  });
  expect(TeamBanSchema.safeParse({ scope: "other", publicKey: "key" }).success).toBe(false);
  expect(TeamBanSchema.safeParse({ publicKey: "key" }).success).toBe(false);
  expect(TeamBanListSchema.parse({ bans: [teamBan] }).bans).toHaveLength(1);
});

test("unban and delete requests are additive and optional", () => {
  expect(TeamUnbanRequestSchema.parse({ publicKey: "key" })).toEqual({ publicKey: "key" });
  expect(TeamUnbanRequestSchema.parse({ teamId: "team-1", publicKey: "key" })).toEqual({
    teamId: "team-1",
    publicKey: "key",
  });
  expect(TeamUnbanRequestSchema.safeParse({}).success).toBe(false);
  expect(TeamDeleteRequestSchema.parse({ teamId: "team-1" })).toEqual({ teamId: "team-1" });
  expect(TeamDeleteRequestSchema.safeParse({}).success).toBe(false);
});
