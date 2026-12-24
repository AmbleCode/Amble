import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import {
  PairingSnapshot,
  closeTestSnapshots,
  verifiedTestIdentity,
} from "../../pairing/client-identity/testing.js";
import { TeamAccess } from "./teams.js";
import { PreviewAccess } from "./access.js";
import { TeamBuildDownloads } from "./team-downloads.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const homes: string[] = [];
afterEach(() => {
  closeTestSnapshots();
  for (const home of homes.splice(0)) removeTempDirSync(home);
});
const target = { workspaceId: "workspace", scriptName: "amble-local-publish:app" };
const homeForTest = () => {
  const home = createTempDirSync("amble-team-downloads-", { cleanup: "manual" });
  homes.push(home);
  return home;
};

test("optional team download scope persists separately; ordinary teams and old strict rows keep their contract", () => {
  const home = homeForTest(),
    store = new PairingSnapshot(home);
  const teams = new TeamAccess(home, store),
    access = new PreviewAccess(store, () => {});
  const ordinary = teams.createTeam({ name: "View only", targets: [target], expiresInMs: 10000 });
  const enabled = teams.createTeam({
    name: "Packages",
    targets: [target],
    expiresInMs: 10000,
    allowBuildDownloads: true,
  });
  const restart = new TeamAccess(home, store);
  expect(restart.buildDownloadPreferences()).toEqual({ [enabled.id]: true });
  for (const team of [ordinary, enabled]) {
    const invite = restart.createInvitation(team.id);
    const device = restart.redeemAll(
      invite.code,
      verifiedTestIdentity(invite.code, "preview.enroll"),
    ).devices[0]!;
    expect(access.allowsBuildDownloads(device.id, target)).toBe(team.id === enabled.id);
    expect(access.allowsBuildDownloads(device.id, { ...target, workspaceId: "other" })).toBe(false);
    expect(access.authenticate(device.credential).streamScope).toBeUndefined();
  }
  const legacy = JSON.parse(readFileSync(path.join(home, "client-preview-teams.json"), "utf8"));
  expect(
    legacy.teams.every(
      (team: Record<string, unknown>) => !Object.hasOwn(team, "allowBuildDownloads"),
    ),
  ).toBe(true);
  restart.deleteTeam(enabled.id);
  expect(new TeamAccess(home, store).buildDownloadPreferences()).toEqual({});
});

test("a failed preference save never creates enabled scope or a team", () => {
  const home = homeForTest();
  const store = new PairingSnapshot(home),
    teams = new TeamAccess(home, store);
  mkdirSync(path.join(home, "client-preview-team-downloads.json"));
  expect(() =>
    teams.createTeam({
      name: "Packages",
      targets: [target],
      expiresInMs: 10000,
      allowBuildDownloads: true,
    }),
  ).toThrow();
  expect(teams.listTeams()).toEqual([]);
  expect(teams.buildDownloadPreferences()).toEqual({});
  expect(store.read().previews).toEqual([]);
});

test("malformed and oversized preference stores fail closed without loading grants", () => {
  const home = homeForTest(),
    file = path.join(home, "client-preview-team-downloads.json");
  writeFileSync(file, JSON.stringify({ version: 1, teamIds: ["team"], allowBuildDownloads: true }));
  expect(() => new TeamBuildDownloads(home)).toThrow("TEAM_STORAGE_DENIED");
  writeFileSync(file, " ".repeat(9000));
  expect(() => new TeamBuildDownloads(home)).toThrow("TEAM_STORAGE_DENIED");
});
