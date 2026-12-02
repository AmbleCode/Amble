import { describe, expect, it } from "vitest";
import { classifyBotSkills } from "./policy.js";
import type { CuratorPolicyInput, CuratorSkillRecord } from "./contracts.js";
import { BotsCuratorService } from "./service.js";
import { createBotsCuratorRpc } from "./rpc.js";

const DAY = 24 * 60 * 60_000;
const NOW = Date.parse("2026-11-26T12:00:00Z");

function skill(overrides: Partial<CuratorSkillRecord> = {}): CuratorSkillRecord {
  return {
    skillName: "review-prs",
    scope: "project",
    projectId: "project-1",
    origin: "agent",
    status: "active",
    createdAt: NOW - 40 * DAY,
    lastChangedAt: NOW - 40 * DAY,
    lastUsedAt: null,
    ...overrides,
  };
}
const input = (overrides: Partial<CuratorPolicyInput> = {}): CuratorPolicyInput => ({
  skill: skill(),
  pinned: false,
  scheduled: false,
  alreadyProposed: false,
  ...overrides,
});

describe("ADR-0319 curator policy", () => {
  it("skips non-agent, pinned and scheduled skills", () => {
    const result = classifyBotSkills(
      [
        input({ skill: skill({ origin: "owner" }) }),
        input({ pinned: true }),
        input({ scheduled: true }),
        input({ skill: skill({ status: "archived" }) }),
      ],
      NOW,
    );
    expect(result.candidates).toEqual([]);
    expect(result.skipped.map((row) => row.reason)).toEqual([
      "not_agent_created",
      "pinned",
      "scheduled",
      "not_agent_created",
    ]);
  });

  it("marks stale at 14 days and archive at 30 without ever deleting", () => {
    const result = classifyBotSkills(
      [
        input({ skill: skill({ skillName: "young", lastChangedAt: NOW - 10 * DAY }) }),
        input({ skill: skill({ skillName: "stale", lastChangedAt: NOW - 20 * DAY }) }),
        input({ skill: skill({ skillName: "archive", lastChangedAt: NOW - 31 * DAY }) }),
      ],
      NOW,
    );
    expect(result.candidates.map((row) => [row.skillName, row.state])).toEqual([
      ["archive", "archive"],
      ["stale", "stale"],
    ]);
  });

  it("prefers a measured last use over the last change", () => {
    const result = classifyBotSkills(
      [
        input({
          skill: skill({ lastChangedAt: NOW - 60 * DAY, lastUsedAt: NOW - 2 * DAY }),
        }),
      ],
      NOW,
    );
    expect(result.candidates).toEqual([]);
  });
});

describe("ADR-0319 curator service", () => {
  function fixture() {
    let settings = {
      enabled: true,
      pins: [] as Array<{ skillName: string; projectId: string; scope: "project" | "user" }>,
    };
    const submitted: string[] = [];
    const service = new BotsCuratorService({
      readSettings: () => settings,
      saveSettings: (next) => {
        settings = { enabled: next.enabled ?? false, pins: next.pins ?? [] };
      },
      listSkills: async () => [
        skill({ skillName: "old", lastChangedAt: NOW - 40 * DAY }),
        skill({ skillName: "older", lastChangedAt: NOW - 50 * DAY }),
        skill({ skillName: "fresh", lastChangedAt: NOW - 3 * DAY }),
        skill({ skillName: "pinned", lastChangedAt: NOW - 50 * DAY }),
      ],
      isScheduled: async () => false,
      isProposed: async () => false,
      submitArchiveProposal: async (row) => {
        submitted.push(row.skillName);
        return {
          skillName: row.skillName,
          projectId: row.projectId,
          proposalId: `p-${row.skillName}`,
        };
      },
      listArchived: async () => [],
      requestRestore: async (proposalId) => ({
        proposalId,
        skillName: "old",
        projectId: "project-1",
        archivedAt: NOW,
      }),
      now: () => NOW,
    });
    return { service, submitted, setEnabled: (v: boolean) => (settings.enabled = v) };
  }

  it("submits only archive proposals and never for pinned skills", async () => {
    const f = fixture();
    await f.service.setPinned("pinned", "project-1", "project", true);
    const result = await f.service.run();
    expect(f.submitted.sort()).toEqual(["old", "older"]);
    expect(result.proposed).toHaveLength(2);
  });

  it("refuses to run while the setting is off", async () => {
    const f = fixture();
    f.setEnabled(false);
    await expect(f.service.run()).rejects.toMatchObject({ code: "SONG_BOT_CURATOR_DENIED" });
  });

  it("refuses a Viewer before parsing", async () => {
    const f = fixture();
    const rpc = createBotsCuratorRpc(f.service);
    await expect(
      rpc.execute({ ownerAllowed: () => false }, { action: "run" }),
    ).rejects.toMatchObject({ code: "SONG_BOT_CURATOR_DENIED" });
  });
});
