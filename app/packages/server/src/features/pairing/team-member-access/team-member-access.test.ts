import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { closeTestSnapshots, PairingSnapshot, pairingTestSql } from "../client-identity/testing.js";
import {
  createTeamAdmission,
  grantAllows,
  noTeamSwitches,
  TEAM_LEASE_MS,
  TeamAccessStore,
  teamPreset,
  type TeamGrant,
  type TeamOperation,
} from "./index.js";
import type { TeamProofContext } from "@getpaseo/protocol/team-member";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

const org = randomUUID();
const member = randomUUID();
const ownerId = randomUUID();
const memberRef = randomUUID();
const proof = "a".repeat(64);
const chat: TeamOperation = { kind: "chat", action: "read", chatId: "c1", projectId: "p1" };
const send: TeamOperation = { ...chat, action: "send" };
const homes: string[] = [];

afterEach(() => {
  closeTestSnapshots();
  for (const home of homes.splice(0)) removeTempDirSync(home);
});

function setup() {
  const home = createTempDirSync("team-access-", { cleanup: "manual" });
  homes.push(home);
  const clock = { time: 1_000_000 };
  const store = new TeamAccessStore(new PairingSnapshot(home), () => clock.time);
  const service = { answer: {} as Record<string, unknown>, account: member, fail: false };
  const admission = createTeamAdmission({
    hostId: "host-1",
    daemonPublicKeyB64: "key",
    store,
    now: () => clock.time,
    monotonicNow: () => clock.time,
    verify: async (context) => {
      if (service.fail) throw new Error("offline");
      return {
        ...context,
        accountId: service.account,
        memberRef,
        expiresAt: new Date(clock.time + 3_600_000).toISOString(),
        member: true,
        entitled: true,
        ...service.answer,
      };
    },
  });
  const enter = (context: TeamProofContext = admission.challenge()) =>
    admission.admit(context, proof, new AbortController().signal);
  const share = (switches = teamPreset("viewer", { projectIds: ["p1"] })) => {
    store.link(org, ownerId);
    return store.setGrant({ accountId: member, memberRef, label: "Sam", switches, revision: null });
  };
  return { home, clock, store, service, admission, enter, share };
}

describe("switches", () => {
  const grant = (switches: TeamGrant["switches"]): TeamGrant => ({
    id: randomUUID(),
    orgId: org,
    accountId: member,
    memberRef,
    label: "Sam",
    isolation: "none",
    switches,
    revision: 1,
    createdAt: 0,
  });
  const everything: TeamOperation[] = [
    chat,
    send,
    { kind: "app", action: "view", workspaceId: "w", scriptName: "web" },
    { kind: "developer" },
    { kind: "desktop", action: "view", screenId: "s" },
    { kind: "bot", action: "use", botId: "b", workspaceIds: [] },
  ];

  it("refuses every operation for a new person", () => {
    for (const operation of everything)
      expect(grantAllows(grant(noTeamSwitches()), operation)).toBe(false);
  });

  it("keeps read and view levels from acting, and each level inside its list", () => {
    const viewer = grant(
      teamPreset("viewer", {
        projectIds: ["p1"],
        targets: [{ workspaceId: "w", scriptName: "web" }],
      }),
    );
    expect(grantAllows(viewer, chat)).toBe(true);
    expect(grantAllows(viewer, send)).toBe(false);
    expect(grantAllows(viewer, { ...chat, projectId: "p2" })).toBe(false);
    expect(grantAllows(viewer, { ...chat, projectId: null })).toBe(false);
    const app = { kind: "app", workspaceId: "w", scriptName: "web" } as const;
    expect(grantAllows(viewer, { ...app, action: "view" })).toBe(true);
    expect(grantAllows(viewer, { ...app, action: "run" })).toBe(false);
    expect(grantAllows(viewer, { ...app, action: "view", scriptName: "api" })).toBe(false);
    expect(grantAllows(viewer, { kind: "developer" })).toBe(false);
  });

  it("never turns on remote desktop or Bots from a preset", () => {
    const developer = teamPreset("developer", { projectIds: ["p1"] });
    expect(developer.desktop.level).toBe("off");
    expect(developer.bots).toEqual([]);
  });

  it("limits desktop control and pauses a Bot that reaches a new workspace", () => {
    const chosen = grant({
      ...noTeamSwitches(),
      desktop: { level: "view", screenIds: ["s"] },
      bots: [{ botId: "b", level: "use", workspaceIds: ["w"] }],
    });
    expect(grantAllows(chosen, { kind: "desktop", action: "control", screenId: "s" })).toBe(false);
    const bot = { kind: "bot", botId: "b" } as const;
    expect(grantAllows(chosen, { ...bot, action: "use", workspaceIds: ["w"] })).toBe(true);
    expect(grantAllows(chosen, { ...bot, action: "manage", workspaceIds: ["w"] })).toBe(false);
    expect(grantAllows(chosen, { ...bot, action: "use", workspaceIds: ["w", "x"] })).toBe(false);
  });
});

describe("store", () => {
  it("grants nothing until the owner shares the computer, and refuses stale edits", () => {
    const { store } = setup();
    const switches = teamPreset("viewer", {});
    expect(
      store.setGrant({ accountId: member, memberRef, label: "Sam", switches, revision: null }),
    ).toBeNull();
    store.link(org, ownerId);
    expect(store.grantFor(member)).toBeNull();
    expect(
      store.setGrant({ accountId: member, memberRef, label: "Sam", switches, revision: null })
        ?.revision,
    ).toBe(1);
    expect(
      store.setGrant({ accountId: member, memberRef, label: "Sam", switches, revision: null }),
    ).toBeNull();
    expect(
      store.setGrant({ accountId: member, memberRef, label: "Sam", switches, revision: 1 })
        ?.revision,
    ).toBe(2);
  });

  it("drops every grant when the computer is shared with another team or unshared", () => {
    const { store, share } = setup();
    share();
    store.link(randomUUID(), ownerId);
    expect(store.grantFor(member)).toBeNull();
    store.link(org, ownerId);
    expect(store.grantFor(member)).toBeNull();
    store.setGrant({
      accountId: member,
      memberRef,
      label: "Sam",
      switches: noTeamSwitches(),
      revision: null,
    });
    store.unlink();
    expect(store.linkedOrg()).toBeNull();
    expect(store.grantFor(member)).toBeNull();
  });

  it("leaves a computer that never shared with a Team unwritten at sign-out", () => {
    const { home, store } = setup();
    const pairing = new PairingSnapshot(home);
    const before = pairing.read().generation;
    store.unlink();
    expect(pairing.read().generation).toBe(before);
    pairing.close();
  });

  it("reads an unfamiliar isolation or switch as no grant", () => {
    const { home, store, share } = setup();
    const saved = share()!;
    pairingTestSql(
      home,
      "UPDATE amble_team_grants_v1 SET record=?",
      JSON.stringify({ ...saved, isolation: "container" }),
    );
    expect(store.grantFor(member)).toBeNull();
    pairingTestSql(
      home,
      "UPDATE amble_team_grants_v1 SET record=?",
      JSON.stringify({ ...saved, switches: { ...saved.switches, billing: true } }),
    );
    expect(store.grantFor(member)).toBeNull();
  });

  it("logs what was granted, used, refused and removed, newest first", async () => {
    const { store, share, enter } = setup();
    share();
    const session = await enter();
    session.allows(chat);
    session.allows(send);
    store.revoke(member);
    expect(store.activity().map((entry) => entry.action)).toEqual([
      "revoked",
      "refused",
      "allowed",
      "admitted",
      "granted",
      "linked",
    ]);
  });
});

describe("admission", () => {
  it("admits a member with a grant and applies it to each operation", async () => {
    const { share, enter } = setup();
    share();
    const session = await enter();
    expect(session.allows(chat)).toBe(true);
    expect(session.allows(send)).toBe(false);
    expect(session.allows({ kind: "developer" })).toBe(false);
  });

  it("gives no challenge for an unshared computer and refuses a member without a grant", async () => {
    const { store, admission, enter } = setup();
    expect(() => admission.challenge()).toThrow("TEAM_ACCESS_DENIED");
    store.link(org, ownerId);
    await expect(enter()).rejects.toThrow("TEAM_ACCESS_DENIED");
  });

  it.each([
    ["not a member", { member: false }],
    ["unpaid", { entitled: false }],
    ["another team", { orgId: randomUUID() }],
    ["another computer", { hostId: "host-2" }],
    ["another challenge", { challenge: "b".repeat(64) }],
    ["an unknown field", { role: "owner" }],
    ["already expired", { expiresAt: "1970-01-01T00:00:00Z" }],
  ])("refuses a service answer for %s", async (_name, answer) => {
    const { service, share, enter } = setup();
    share();
    service.answer = answer;
    await expect(enter()).rejects.toThrow("TEAM_ACCESS_DENIED");
  });

  it("refuses when the account service cannot be reached", async () => {
    const { service, share, enter } = setup();
    share();
    service.fail = true;
    await expect(enter()).rejects.toThrow("TEAM_ACCESS_DENIED");
  });

  it("uses each challenge once, and only one this computer issued", async () => {
    const { clock, admission, share, enter } = setup();
    share();
    const context = admission.challenge();
    await enter(context);
    await expect(enter(context)).rejects.toThrow("TEAM_ACCESS_DENIED");
    await expect(enter({ ...context, challenge: "c".repeat(64) })).rejects.toThrow();
    const late = admission.challenge();
    clock.time += 60_000;
    await expect(enter(late)).rejects.toThrow("TEAM_ACCESS_DENIED");
  });

  it("ends the session when access is removed, narrowed, widened or unshared", async () => {
    for (const change of [
      (s: TeamAccessStore) => s.revoke(member),
      (s: TeamAccessStore) =>
        s.setGrant({
          accountId: member,
          memberRef,
          label: "Sam",
          switches: noTeamSwitches(),
          revision: 1,
        }),
      (s: TeamAccessStore) =>
        s.setGrant({
          accountId: member,
          memberRef,
          label: "Sam",
          switches: teamPreset("developer", {}),
          revision: 1,
        }),
      (s: TeamAccessStore) => s.unlink(),
    ]) {
      const { store, share, enter } = setup();
      share();
      const session = await enter();
      change(store);
      expect(session.signal.aborted).toBe(true);
      expect(session.allows(chat)).toBe(false);
    }
  });

  it("ends when the lease runs out, and lasts while the person can still prove membership", async () => {
    const { clock, admission, share, enter } = setup();
    share();
    const session = await enter();
    clock.time += TEAM_LEASE_MS - 1;
    expect(await session.renew(admission.challenge(), proof)).toBe(true);
    clock.time += TEAM_LEASE_MS - 1;
    expect(session.allows(chat)).toBe(true);
    clock.time += 1;
    expect(session.allows(chat)).toBe(false);
    expect(await session.renew(admission.challenge(), proof)).toBe(false);
  });

  it("needs access again after the person leaves the team and rejoins", async () => {
    const { service, admission, share, enter } = setup();
    share();
    const session = await enter();
    service.answer = { memberRef: randomUUID() };
    await expect(enter()).rejects.toThrow("TEAM_ACCESS_DENIED");
    expect(await session.renew(admission.challenge(), proof)).toBe(false);
    expect(session.signal.aborted).toBe(true);
  });

  it("ends a removed member and refuses to renew as somebody else", async () => {
    for (const answer of [{ member: false }, { accountId: randomUUID() }]) {
      const { service, admission, share, enter } = setup();
      share();
      const session = await enter();
      service.answer = answer;
      expect(await session.renew(admission.challenge(), proof)).toBe(false);
      expect(session.signal.aborted).toBe(true);
    }
  });
});

describe("when the account service cannot be reached", () => {
  const renewAfter = async (error: string) => {
    const f = setup();
    let failing = false;
    const admission = createTeamAdmission({
      hostId: "host-1",
      daemonPublicKeyB64: "key",
      store: f.store,
      now: () => f.clock.time,
      monotonicNow: () => f.clock.time,
      verify: async (context) => {
        if (failing) throw new Error(error);
        return {
          ...context,
          accountId: member,
          memberRef,
          // The proof itself is short-lived; the lease it earns is not tied to that.
          expiresAt: new Date(f.clock.time + 90_000).toISOString(),
          member: true,
          entitled: true,
        };
      },
    });
    f.share();
    const signal = new AbortController().signal;
    const session = await admission.admit(admission.challenge(), proof, signal);
    failing = true;
    f.clock.time += 60_000;
    const renewed = await session.renew(admission.challenge(), proof);
    return { f, session, renewed };
  };

  it("keeps the access already earned for five minutes and no longer", async () => {
    const { f, session, renewed } = await renewAfter("TEAM_ACCESS_UNAVAILABLE");
    expect(renewed).toBe(true);
    f.clock.time += TEAM_LEASE_MS - 60_000 - 1;
    expect(session.allows(chat)).toBe(true);
    f.clock.time += 1;
    expect(session.allows(chat)).toBe(false);
    expect(session.signal.aborted).toBe(true);
    expect(TEAM_LEASE_MS).toBe(5 * 60_000);
  });

  it("ends at once when the service refuses instead", async () => {
    const { session, renewed } = await renewAfter("TEAM_ACCESS_DENIED");
    expect(renewed).toBe(false);
    expect(session.signal.aborted).toBe(true);
  });
});
