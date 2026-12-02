import { describe, expect, it, vi } from "vitest";
import { SkillCuratorService } from "./curator.js";
import { SkillLearningLoopService } from "./service.js";
import { canonical, fixture, learner, observation, skill } from "./test-fixtures.js";

const request = {
  scheduleId: "canonical-schedule",
  runId: "canonical-run",
  learner,
  consentId: "owner-consent",
};
function curatorFixture() {
  const f = fixture();
  f.setPolicy({
    revision: 1,
    autoRefine: false,
    curator: { scheduleId: request.scheduleId, minimumIdleDays: 30 },
  });
  f.ports.delegate = vi.fn(async () => ({
    proposals: [
      {
        action: "archive",
        skillName: "testing",
        baseRevision: "v1",
        rationale: "Complete inactive window",
      },
    ],
  }));
  return f;
}
describe("opt-in skill curator", () => {
  it("proposes reversible archival only with canonical scheduled-run authority and complete usage evidence", async () => {
    const { access, ports } = curatorFixture();
    expect(await new SkillCuratorService(ports).run(access, request)).toEqual([
      { proposalId: "skill-proposal", status: "pending" },
    ]);
    expect(ports.assertScheduledRun).toHaveBeenCalledWith(
      access,
      expect.objectContaining({ scheduleId: request.scheduleId, runId: request.runId }),
    );
    expect(ports.submitSkillProposal).toHaveBeenCalledWith({
      action: "archive",
      skillName: "testing",
      scope: "project",
      baseRevision: "v1",
      rationale: "Complete inactive window",
      evidence: [{ kind: "source-revision", ref: '["testing","v1"]' }, ...observation.evidence],
      origin: "curator",
      proposedBy: { agentId: "learner", projectId: "project" },
    });
  });
  it("defaults off and never manufactures a schedule", async () => {
    const { access, ports } = fixture();
    await expect(new SkillCuratorService(ports).run(access, request)).rejects.toMatchObject({
      code: "SKILL_LEARNING_DENIED",
    });
    expect(ports.delegate).not.toHaveBeenCalled();
  });
  it("configuration rejects a foreign or disabled schedule", async () => {
    const { access, ports } = fixture();
    ports.readSchedule = async () => ({
      id: request.scheduleId,
      projectId: "foreign",
      purpose: "skill-curator",
      enabled: true,
    });
    await expect(
      new SkillLearningLoopService(ports).configure(access, {
        revision: 0,
        autoRefine: false,
        curator: { scheduleId: request.scheduleId, minimumIdleDays: 30 },
      }),
    ).rejects.toMatchObject({ code: "SKILL_LEARNING_DENIED" });
    expect(ports.savePolicy).not.toHaveBeenCalled();
  });
  it.each([null, true])("refuses archival with observedUse=%s", async (observedUse) => {
    const { access, ports } = curatorFixture();
    ports.readEffectiveness = async () => canonical([{ ...observation, observedUse }]);
    await expect(new SkillCuratorService(ports).run(access, request)).rejects.toMatchObject({
      code: "SKILL_LEARNING_DENIED",
    });
    expect(ports.submitSkillProposal).not.toHaveBeenCalled();
  });
  it.each(["partial", "unavailable"] as const)(
    "refuses archival with %s coverage",
    async (coverage) => {
      const { access, ports } = curatorFixture();
      ports.readEffectiveness = async () => canonical([{ ...observation, coverage }]);
      await expect(new SkillCuratorService(ports).run(access, request)).rejects.toMatchObject({
        code: "SKILL_LEARNING_DENIED",
      });
      expect(ports.submitSkillProposal).not.toHaveBeenCalled();
    },
  );
  it("missing observations never justify archival", async () => {
    const { access, ports } = curatorFixture();
    ports.readEffectiveness = async () => canonical([]);
    await expect(new SkillCuratorService(ports).run(access, request)).rejects.toMatchObject({
      code: "SKILL_LEARNING_DENIED",
    });
    expect(ports.submitSkillProposal).not.toHaveBeenCalled();
  });
  it("excludes pinned and owner-created skills before provider disclosure", async () => {
    const { access, ports } = curatorFixture();
    ports.listSkills = async () =>
      canonical([
        { ...skill, pinned: true },
        { ...skill, id: "owner-skill", origin: "owner" },
      ]);
    expect(await new SkillCuratorService(ports).run(access, request)).toEqual([]);
    expect(ports.delegate).not.toHaveBeenCalled();
  });
  it("honors an owner pin added during the review", async () => {
    const { access, ports } = curatorFixture();
    ports.listSkills = vi
      .fn()
      .mockResolvedValueOnce(canonical([skill]))
      .mockResolvedValue(canonical([{ ...skill, pinned: true }]));
    await expect(new SkillCuratorService(ports).run(access, request)).rejects.toMatchObject({
      code: "SKILL_LEARNING_DENIED",
    });
    expect(ports.submitSkillProposal).not.toHaveBeenCalled();
  });
  it("schedule disable during provider work prevents proposals", async () => {
    const { access, ports } = curatorFixture();
    ports.delegate = async () => {
      ports.readSchedule = async () => ({
        id: request.scheduleId,
        projectId: "project",
        purpose: "skill-curator",
        enabled: false,
      });
      return { proposals: [] };
    };
    await expect(new SkillCuratorService(ports).run(access, request)).rejects.toMatchObject({
      code: "SKILL_LEARNING_DENIED",
    });
    expect(ports.submitSkillProposal).not.toHaveBeenCalled();
  });
  it("permits consolidation proposals without interpreting unknown usage as inactive", async () => {
    const { access, ports } = curatorFixture();
    ports.readEffectiveness = async () => canonical([]);
    const patch =
      "--- a/SKILL.md\n+++ b/SKILL.md\n@@ -5,1 +5,1 @@\n-old\n+Consolidated instructions\n";
    ports.delegate = async () => ({
      proposals: [
        {
          action: "patch",
          skillName: "testing",
          baseRevision: "v1",
          patch,
          rationale: "Consolidate duplicate guidance",
        },
      ],
    });
    expect(await new SkillCuratorService(ports).run(access, request)).toHaveLength(1);
    expect(ports.submitSkillProposal).toHaveBeenCalledWith(
      expect.objectContaining({ action: "patch", patch, baseRevision: "v1" }),
    );
  });
});
