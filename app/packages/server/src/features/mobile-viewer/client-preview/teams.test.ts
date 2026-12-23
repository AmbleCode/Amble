import { readFileSync, rmSync as originalrmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createSigningIdentity } from "@getpaseo/relay/e2ee";
import { expect, test } from "vitest";
import { OWNER_PERMISSIONS } from "../../../server/authorization/index.js";
import { RemoteAccess } from "../../remote-routes/remote-access/access.js";
import { PairingSnapshot, closeTestSnapshots } from "../../pairing/client-identity/testing.js";
import { verifiedTestIdentity } from "../../pairing/client-identity/testing.js";
import { PreviewAccess } from "./access.js";
import { TeamAccess } from "./teams.js";
import { createTempDirSync } from "../../../test-utils/temp-dir.js";

const target = { workspaceId: "notes", scriptName: "dev" };

function setup() {
  const home = createTempDirSync("amble-teams-", { cleanup: "manual" });
  let now = Date.now();
  const store = new PairingSnapshot(home);
  const preview = new PreviewAccess(store, () => undefined);
  const teams = new TeamAccess(
    home,
    store,
    () => undefined,
    () => now,
  );
  const owners = new RemoteAccess(store, () => {});
  owners.setTeamGuard(teams);
  return {
    home,
    store,
    preview,
    teams,
    owners,
    advance: (ms: number) => (now += ms),
    now: () => now,
  };
}

function teardown(home: string) {
  rmSync(home, { recursive: true, force: true });
}

test("expired team invite cannot be redeemed", () => {
  const { home, teams, advance } = setup();
  try {
    const team = teams.createTeam({
      name: "Crew",
      expiresInMs: 1000,
      targets: [target],
      streamSourceId: "unity-my-game",
    });
    const invitation = teams.createInvitation(team.id);
    advance(60_000);
    expect(() =>
      teams.redeemAll(invitation.code, verifiedTestIdentity(invitation.code, "preview.enroll")),
    ).toThrow("TEAM_INVITE_EXPIRED");
    expect(teams.members(team.id)).toHaveLength(0);
  } finally {
    teardown(home);
  }
});

test("team join records member devices with join method team", () => {
  const { home, teams, preview } = setup();
  try {
    const team = teams.createTeam({
      name: "Crew",
      expiresInMs: 3_600_000,
      targets: [target],
      streamSourceId: "unity-my-game",
    });
    const invitation = teams.createInvitation(team.id);
    const joined = teams.redeemAll(
      invitation.code,
      verifiedTestIdentity(invitation.code, "preview.enroll"),
      "Alex phone",
    );
    expect(joined.teamId).toBe(team.id);
    expect(joined.devices).toHaveLength(1);
    expect(joined.devices[0]?.target).toEqual(target);
    const members = teams.members(team.id);
    expect(members).toHaveLength(1);
    expect(members[0]).toMatchObject({ teamId: team.id, joinMethod: "team" });
    expect(preview.authenticate(joined.devices[0]!.credential).id).toBe(joined.devices[0]!.id);
  } finally {
    teardown(home);
  }
});

test("a team mints one device per shared target and scopes each to that target", () => {
  const { home, teams, preview } = setup();
  try {
    const other = { workspaceId: "tasks", scriptName: "dev" };
    const team = teams.createTeam({
      name: "Crew",
      expiresInMs: 3_600_000,
      targets: [target, other],
      streamSourceId: "unity-my-game",
    });
    const invitation = teams.createInvitation(team.id);
    const joined = teams.redeemAll(
      invitation.code,
      verifiedTestIdentity(invitation.code, "preview.enroll"),
    );
    expect(joined.devices).toHaveLength(2);
    expect(joined.devices.map((device) => device.target)).toEqual([target, other]);
    const [first, second] = joined.devices;
    expect(preview.authenticate(first!.credential).target).toEqual(target);
    expect(preview.authenticate(second!.credential).target).toEqual(other);
    expect(teams.members(team.id)).toHaveLength(2);
  } finally {
    teardown(home);
  }
});

test("team members cannot be promoted to owner or developer", () => {
  const { home, teams, owners } = setup();
  try {
    const team = teams.createTeam({
      name: "Crew",
      expiresInMs: 3_600_000,
      targets: [target],
      streamSourceId: "unity-my-game",
    });
    const invitation = teams.createInvitation(team.id);
    const key = createSigningIdentity();
    teams.redeemAll(invitation.code, verifiedTestIdentity(invitation.code, "preview.enroll", key));
    const ownerInvitation = owners.approve({ permissions: [...OWNER_PERMISSIONS] });
    expect(() =>
      owners.enroll(
        ownerInvitation.code,
        verifiedTestIdentity(ownerInvitation.code, "owner.enroll", key),
      ),
    ).toThrow("TEAM_MEMBER_PROMOTION_DENIED");
    // Developer invitations are retired; a forged Developer-format code is still refused for a Team member.
    const developerCode = "A".repeat(43);
    expect(() =>
      owners.enroll(developerCode, verifiedTestIdentity(developerCode, "owner.enroll", key)),
    ).toThrow("TEAM_MEMBER_PROMOTION_DENIED");
    expect(owners.list()).toHaveLength(0);
  } finally {
    teardown(home);
  }
});

test("kick removes access but allows re-join", () => {
  const { home, teams, preview } = setup();
  try {
    const team = teams.createTeam({
      name: "Crew",
      expiresInMs: 3_600_000,
      targets: [target],
      streamSourceId: "unity-my-game",
    });
    const invitation = teams.createInvitation(team.id);
    const key = createSigningIdentity();
    const joined = teams.redeemAll(
      invitation.code,
      verifiedTestIdentity(invitation.code, "preview.enroll", key),
    );
    const deviceId = joined.devices[0]!.id;
    teams.kick(team.id, deviceId);
    expect(teams.members(team.id)).toHaveLength(0);
    expect(() => preview.authenticate(joined.devices[0]!.credential)).toThrow(
      "PREVIEW_ACCESS_DENIED",
    );
    const rejoined = teams.redeemAll(
      invitation.code,
      verifiedTestIdentity(invitation.code, "preview.enroll", key),
    );
    expect(rejoined.devices).toHaveLength(1);
    expect(teams.members(team.id)).toHaveLength(1);
  } finally {
    teardown(home);
  }
});

test("ban blocks re-join for that team", () => {
  const { home, teams } = setup();
  try {
    const team = teams.createTeam({
      name: "Crew",
      expiresInMs: 3_600_000,
      targets: [target],
      streamSourceId: "unity-my-game",
    });
    const invitation = teams.createInvitation(team.id);
    const key = createSigningIdentity();
    const joined = teams.redeemAll(
      invitation.code,
      verifiedTestIdentity(invitation.code, "preview.enroll", key),
    );
    teams.ban(team.id, joined.devices[0]!.id);
    expect(teams.members(team.id)).toHaveLength(0);
    expect(() =>
      teams.redeemAll(
        invitation.code,
        verifiedTestIdentity(invitation.code, "preview.enroll", key),
      ),
    ).toThrow("TEAM_JOIN_DENIED");
  } finally {
    teardown(home);
  }
});

test("the first ban is team-scoped and leaves other teams joinable", () => {
  const { home, teams } = setup();
  try {
    const teamA = teams.createTeam({
      name: "Alpha",
      expiresInMs: 3_600_000,
      targets: [target],
      streamSourceId: "unity-my-game",
    });
    const teamB = teams.createTeam({
      name: "Bravo",
      expiresInMs: 3_600_000,
      targets: [target],
      streamSourceId: "unity-my-game",
    });
    const inviteA = teams.createInvitation(teamA.id);
    const inviteB = teams.createInvitation(teamB.id);
    const key = createSigningIdentity();
    const joinedA = teams.redeemAll(
      inviteA.code,
      verifiedTestIdentity(inviteA.code, "preview.enroll", key),
    );
    teams.redeemAll(inviteB.code, verifiedTestIdentity(inviteB.code, "preview.enroll", key));
    teams.ban(teamA.id, joinedA.devices[0]!.id);
    expect(teams.isHostBanned(key.publicKey)).toBe(false);
    expect(() =>
      teams.redeemAll(inviteA.code, verifiedTestIdentity(inviteA.code, "preview.enroll", key)),
    ).toThrow("TEAM_JOIN_DENIED");
    const rejoinedB = teams.redeemAll(
      inviteB.code,
      verifiedTestIdentity(inviteB.code, "preview.enroll", key),
    );
    expect(rejoinedB.devices).toHaveLength(1);
  } finally {
    teardown(home);
  }
});

test("a repeat ban escalates to a host-wide ban across every team", () => {
  const { home, teams } = setup();
  try {
    const teamA = teams.createTeam({
      name: "Alpha",
      expiresInMs: 3_600_000,
      targets: [target],
      streamSourceId: "unity-my-game",
    });
    const teamB = teams.createTeam({
      name: "Bravo",
      expiresInMs: 3_600_000,
      targets: [target],
      streamSourceId: "unity-my-game",
    });
    const teamC = teams.createTeam({
      name: "Charlie",
      expiresInMs: 3_600_000,
      targets: [target],
      streamSourceId: "unity-my-game",
    });
    const inviteA = teams.createInvitation(teamA.id);
    const inviteB = teams.createInvitation(teamB.id);
    const inviteC = teams.createInvitation(teamC.id);
    const key = createSigningIdentity();
    const joinedA = teams.redeemAll(
      inviteA.code,
      verifiedTestIdentity(inviteA.code, "preview.enroll", key),
    );
    const joinedB = teams.redeemAll(
      inviteB.code,
      verifiedTestIdentity(inviteB.code, "preview.enroll", key),
    );
    teams.ban(teamA.id, joinedA.devices[0]!.id);
    teams.ban(teamB.id, joinedB.devices[0]!.id);
    expect(teams.isHostBanned(key.publicKey)).toBe(true);
    expect(() =>
      teams.redeemAll(inviteC.code, verifiedTestIdentity(inviteC.code, "preview.enroll", key)),
    ).toThrow("TEAM_JOIN_DENIED");
    // The host-wide ban is identity-scoped: an unrelated device still joins.
    expect(
      teams.redeemAll(inviteC.code, verifiedTestIdentity(inviteC.code, "preview.enroll")).devices,
    ).toHaveLength(1);
  } finally {
    teardown(home);
  }
});

test("single-user approve and enroll flow is unchanged", () => {
  const { home, preview, teams } = setup();
  try {
    teams.createTeam({
      name: "Crew",
      expiresInMs: 3_600_000,
      targets: [target],
      streamSourceId: "unity-my-game",
    });
    const code = preview.approve("Solo phone", target);
    expect(typeof code).toBe("string");
    const enrolled = preview.enroll(code, verifiedTestIdentity(code, "preview.enroll"));
    expect(preview.authenticate(enrolled.credential).id).toBe(enrolled.id);
  } finally {
    teardown(home);
  }
});

test("a persisted invitation survives a host restart and persists only its hash", () => {
  const { home, store, teams } = setup();
  try {
    const team = teams.createTeam({
      name: "Crew",
      expiresInMs: 3_600_000,
      targets: [target],
      streamSourceId: "unity-my-game",
    });
    const invitation = teams.createInvitation(team.id);
    const raw = JSON.parse(readFileSync(path.join(home, "client-preview-teams.json"), "utf8"));
    expect(raw.version).toBe(2);
    expect(raw.invitations).toHaveLength(1);
    expect(raw.invitations[0].teamId).toBe(team.id);
    expect(JSON.stringify(raw)).not.toContain(invitation.code);
    const restarted = new TeamAccess(
      home,
      store,
      () => undefined,
      () => Date.now(),
    );
    expect(restarted.activeInvitation(team.id).active).toBe(true);
    const joined = restarted.redeemAll(
      invitation.code,
      verifiedTestIdentity(invitation.code, "preview.enroll"),
    );
    expect(joined.devices).toHaveLength(1);
  } finally {
    teardown(home);
  }
});

test("a restarted host drops an expired invitation and mints a live replacement", () => {
  const { home, store, teams, advance, now } = setup();
  try {
    const team = teams.createTeam({
      name: "Crew",
      expiresInMs: 1000,
      targets: [target],
      streamSourceId: "unity-my-game",
    });
    const dead = teams.createInvitation(team.id);
    advance(60_000);
    const restarted = new TeamAccess(home, store, () => undefined, now);
    expect(restarted.activeInvitation(team.id).active).toBe(false);
    expect(() =>
      restarted.redeemAll(dead.code, verifiedTestIdentity(dead.code, "preview.enroll")),
    ).toThrow("TEAM_INVITE_EXPIRED");
    const live = restarted.createInvitation(team.id);
    expect(live.code).not.toBe(dead.code);
    expect(restarted.activeInvitation(team.id).active).toBe(true);
    expect(
      restarted.redeemAll(live.code, verifiedTestIdentity(live.code, "preview.enroll")).devices,
    ).toHaveLength(1);
    expect(() =>
      restarted.redeemAll(dead.code, verifiedTestIdentity(dead.code, "preview.enroll")),
    ).toThrow("TEAM_INVITE_EXPIRED");
  } finally {
    teardown(home);
  }
});

test("unban lifts a team-scoped ban and allows re-join without clearing other teams", () => {
  const { home, teams } = setup();
  try {
    const teamA = teams.createTeam({
      name: "Alpha",
      expiresInMs: 3_600_000,
      targets: [target],
      streamSourceId: "unity-my-game",
    });
    const teamB = teams.createTeam({
      name: "Bravo",
      expiresInMs: 3_600_000,
      targets: [target],
      streamSourceId: "unity-my-game",
    });
    const inviteA = teams.createInvitation(teamA.id);
    const inviteB = teams.createInvitation(teamB.id);
    const key = createSigningIdentity();
    const joinedA = teams.redeemAll(
      inviteA.code,
      verifiedTestIdentity(inviteA.code, "preview.enroll", key),
    );
    teams.redeemAll(inviteB.code, verifiedTestIdentity(inviteB.code, "preview.enroll", key));
    teams.ban(teamA.id, joinedA.devices[0]!.id);
    expect(teams.listBans(teamA.id)).toEqual([
      expect.objectContaining({ scope: "team", teamId: teamA.id, publicKey: key.publicKey }),
    ]);
    teams.unban(teamA.id, key.publicKey);
    expect(teams.isHostBanned(key.publicKey)).toBe(false);
    expect(teams.listBans(teamA.id)).toHaveLength(0);
    expect(() => teams.unban(teamA.id, key.publicKey)).toThrow("TEAM_BAN_NOT_FOUND");
    expect(
      teams.redeemAll(inviteA.code, verifiedTestIdentity(inviteA.code, "preview.enroll", key))
        .devices,
    ).toHaveLength(1);
    expect(
      teams.redeemAll(inviteB.code, verifiedTestIdentity(inviteB.code, "preview.enroll", key))
        .devices,
    ).toHaveLength(1);
  } finally {
    teardown(home);
  }
});

test("unban lifts a host-wide escalation", () => {
  const { home, teams } = setup();
  try {
    const teamA = teams.createTeam({
      name: "Alpha",
      expiresInMs: 3_600_000,
      targets: [target],
      streamSourceId: "unity-my-game",
    });
    const teamB = teams.createTeam({
      name: "Bravo",
      expiresInMs: 3_600_000,
      targets: [target],
      streamSourceId: "unity-my-game",
    });
    const inviteA = teams.createInvitation(teamA.id);
    const inviteB = teams.createInvitation(teamB.id);
    const key = createSigningIdentity();
    const joinedA = teams.redeemAll(
      inviteA.code,
      verifiedTestIdentity(inviteA.code, "preview.enroll", key),
    );
    const joinedB = teams.redeemAll(
      inviteB.code,
      verifiedTestIdentity(inviteB.code, "preview.enroll", key),
    );
    teams.ban(teamA.id, joinedA.devices[0]!.id);
    teams.ban(teamB.id, joinedB.devices[0]!.id);
    expect(teams.isHostBanned(key.publicKey)).toBe(true);
    expect(
      teams.listBans().some((ban) => ban.scope === "host" && ban.publicKey === key.publicKey),
    ).toBe(true);
    teams.unban(undefined, key.publicKey);
    expect(teams.isHostBanned(key.publicKey)).toBe(false);
    expect(() => teams.unban(undefined, key.publicKey)).toThrow("TEAM_BAN_NOT_FOUND");
    expect(
      teams.redeemAll(inviteB.code, verifiedTestIdentity(inviteB.code, "preview.enroll", key))
        .devices,
    ).toHaveLength(1);
  } finally {
    teardown(home);
  }
});

test("listBans resolves device labels and scopes", () => {
  const { home, teams } = setup();
  try {
    const team = teams.createTeam({
      name: "Crew",
      expiresInMs: 3_600_000,
      targets: [target],
      streamSourceId: "unity-my-game",
    });
    const invitation = teams.createInvitation(team.id);
    const joined = teams.redeemAll(
      invitation.code,
      verifiedTestIdentity(invitation.code, "preview.enroll"),
      "Alex phone",
    );
    teams.ban(team.id, joined.devices[0]!.id);
    expect(teams.listBans(team.id)).toEqual([
      expect.objectContaining({
        scope: "team",
        teamId: team.id,
        deviceId: joined.devices[0]!.id,
        label: "Alex phone",
      }),
    ]);
  } finally {
    teardown(home);
  }
});

test("deleteTeam revokes members, removes the team and keeps the promotion guard", () => {
  const { home, teams, preview } = setup();
  try {
    const team = teams.createTeam({
      name: "Crew",
      expiresInMs: 3_600_000,
      targets: [target],
      streamSourceId: "unity-my-game",
    });
    const invitation = teams.createInvitation(team.id);
    const key = createSigningIdentity();
    const joined = teams.redeemAll(
      invitation.code,
      verifiedTestIdentity(invitation.code, "preview.enroll", key),
    );
    teams.deleteTeam(team.id);
    expect(teams.listTeams()).toHaveLength(0);
    expect(() => teams.members(team.id)).toThrow("TEAM_JOIN_DENIED");
    expect(() => preview.authenticate(joined.devices[0]!.credential)).toThrow(
      "PREVIEW_ACCESS_DENIED",
    );
    // The identity still joined via a team, so it must stay barred from promotion.
    expect(teams.isTeamIdentity(key.publicKey)).toBe(true);
    // Deleting the team retires its link: the old code can no longer be redeemed.
    expect(() =>
      teams.redeemAll(
        invitation.code,
        verifiedTestIdentity(invitation.code, "preview.enroll", key),
      ),
    ).toThrow("TEAM_INVITE_EXPIRED");
  } finally {
    teardown(home);
  }
});

test("a v1 team file without invitations still parses and migrates on save", () => {
  const { home, store } = setup();
  try {
    const team = {
      id: "team-legacy",
      name: "Legacy crew",
      createdAt: 1_700_000_000_000,
      inviteExpiresAt: 4_000_000_000_000,
      targets: [target],
    };
    const file = path.join(home, "client-preview-teams.json");
    writeFileSync(
      file,
      JSON.stringify({
        version: 1,
        teams: [team],
        members: {},
        bans: {},
        hostBans: [],
        bindings: [],
      }),
    );
    const teams = new TeamAccess(
      home,
      store,
      () => undefined,
      () => Date.now(),
    );
    expect(teams.listTeams()).toHaveLength(1);
    expect(teams.activeInvitation(team.id).active).toBe(false);
    teams.createInvitation(team.id);
    const raw = JSON.parse(readFileSync(file, "utf8"));
    expect(raw.version).toBe(2);
    expect(raw.invitations).toHaveLength(1);
  } finally {
    teardown(home);
  }
});

const rmSync: typeof originalrmSync = (...args) => {
  closeTestSnapshots();
  return originalrmSync(...args);
};
