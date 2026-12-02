import { describe, expect, it } from "vitest";
import { LearningJourneyService } from "./journey.js";
import { canonical, fixture, skill } from "./test-fixtures.js";

const memory = {
  id: "memory",
  title: "Testing lesson",
  text: "Retain test evidence",
  scope: "project" as const,
  status: "active" as const,
  createdAt: "2026-10-26T00:00:00.000Z",
  evidence: [{ kind: "message", ref: "m1" }],
};
describe("learning journey read model", () => {
  it("reads canonical status and chronology without adding a history store or exposing bodies in list", async () => {
    const { access, ports } = fixture();
    ports.listMemories = async () => canonical([memory]);
    ports.listProposals = async () =>
      canonical([
        {
          id: "pending",
          title: "New learning",
          status: "pending",
          createdAt: "2026-10-27T00:00:00.000Z",
          evidence: [],
        },
      ]);
    const service = new LearningJourneyService(ports);
    const rows = await service.list(access);
    expect(rows.map((row) => [row.kind, row.id, row.status])).toEqual([
      ["proposal", "pending", "pending"],
      ["memory", "memory", "active"],
      ["skill", "skill-id", "active"],
    ]);
    expect(rows[1]).not.toHaveProperty("text");
    expect(await service.inspect(access, "memory", "memory")).toEqual(memory);
    expect(await service.inspect(access, "skill", "skill-id")).toEqual(skill);
  });
  it("routes skill removal as a revision-bound archive proposal and preserves the catalog", async () => {
    const { access, ports } = fixture();
    const service = new LearningJourneyService(ports);
    expect(
      await service.requestRemoval(access, {
        kind: "skill",
        id: "skill-id",
        expectedRevision: "v1",
        rationale: "No longer needed",
      }),
    ).toEqual({ proposalId: "skill-proposal", status: "pending" });
    expect(ports.submitSkillProposal).toHaveBeenCalledWith(
      expect.objectContaining({ action: "archive", baseRevision: "v1", skillName: "testing" }),
    );
    expect(await service.inspect(access, "skill", "skill-id")).toEqual(skill);
  });
  it("routes Memory deletion through the existing proposal owner", async () => {
    const { access, ports } = fixture();
    ports.listMemories = async () => canonical([memory]);
    expect(
      await new LearningJourneyService(ports).requestRemoval(access, {
        kind: "memory",
        id: "memory",
        rationale: "Remove stale advice",
      }),
    ).toEqual({ proposalId: "memory-proposal", status: "pending" });
    expect(ports.submitMemoryProposal).toHaveBeenCalledWith({
      op: "remove",
      scope: "project",
      text: memory.text,
      match: memory.text,
      rationale: "Remove stale advice",
      evidence: [{ kind: "journey", ref: "memory:memory" }],
    });
  });
  it("protects pinned skills and stale revisions", async () => {
    const { access, ports } = fixture();
    const service = new LearningJourneyService(ports);
    await expect(
      service.requestRemoval(access, {
        kind: "skill",
        id: "skill-id",
        expectedRevision: "v0",
        rationale: "Remove",
      }),
    ).rejects.toMatchObject({ code: "SKILL_LEARNING_STALE" });
    ports.listSkills = async () => canonical([{ ...skill, pinned: true }]);
    await expect(
      service.requestRemoval(access, {
        kind: "skill",
        id: "skill-id",
        expectedRevision: "v1",
        rationale: "Remove",
      }),
    ).rejects.toMatchObject({ code: "SKILL_LEARNING_DENIED" });
    expect(ports.submitSkillProposal).not.toHaveBeenCalled();
  });
  it("requires owner intent for destructive proposals and current grants for reads", async () => {
    const { access, ports, revoke } = fixture();
    const service = new LearningJourneyService(ports);
    await expect(
      service.requestRemoval(
        { ...access, actor: "agent" },
        { kind: "memory", id: "memory", rationale: "Remove" },
      ),
    ).rejects.toMatchObject({ code: "SKILL_LEARNING_DENIED" });
    revoke();
    await expect(service.list(access)).rejects.toMatchObject({ code: "SKILL_LEARNING_DENIED" });
    expect(ports.listProposals).not.toHaveBeenCalled();
  });
  it("does not return stale read-model data", async () => {
    const { access, ports } = fixture();
    ports.listSkills = async () => ({ items: [skill], current: async () => false });
    await expect(new LearningJourneyService(ports).list(access)).rejects.toMatchObject({
      code: "SKILL_LEARNING_STALE",
    });
  });
});
