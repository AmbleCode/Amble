import { z } from "zod";
import {
  ModelSchema,
  fail,
  type EvidenceSnapshot,
  type LearnedSkill,
  type LearningAccess,
  type LearningLoopPorts,
  type MaintenanceObservation,
  type ProposalReceipt,
} from "./contracts.js";
import { assertAccess, assertSnapshot, readPolicy, runLearner, sourceEvidence } from "./service.js";
import { CURATOR_INSTRUCTIONS, MaintenanceSchema, assertPlainOutput } from "./safety.js";

const CuratorRequestSchema = z.strictObject({
  scheduleId: z.string().min(1).max(200),
  runId: z.string().min(1).max(200),
  learner: ModelSchema,
  consentId: z.string().min(1).max(200),
});
function maintained(skill: LearnedSkill): boolean {
  return (
    skill.origin === "agent" &&
    !skill.pinned &&
    skill.status === "active" &&
    skill.scope === "project"
  );
}
function archivable(
  skill: LearnedSkill,
  observations: MaintenanceObservation[],
  minimumIdleDays: number,
  now: number,
): boolean {
  const matching = observations.filter(
    (row) => row.skillName === skill.skillName && row.revision === skill.revision,
  );
  // A positive or unknown use observation vetoes archive even if another row reports no use.
  if (
    matching.some(
      (row) =>
        row.freshness !== "current" || row.coverage !== "complete" || row.observedUse !== false,
    )
  )
    return false;
  return matching.some((row) => {
    const start = Date.parse(row.windowStart);
    const end = Date.parse(row.windowEnd);
    const currentWindow =
      Number.isFinite(start) && Number.isFinite(end) && end <= now && now - end <= 86400000;
    return currentWindow && end - start >= minimumIdleDays * 86400000 && row.evidence.length > 0;
  });
}

/** Opt-in canonical schedule callback. Archival is an inert, reversible queue proposal. */
export class SkillCuratorService {
  constructor(private readonly ports: LearningLoopPorts) {}

  async run(access: LearningAccess, input: unknown): Promise<ProposalReceipt[]> {
    await assertAccess(access);
    const parsed = CuratorRequestSchema.safeParse(input);
    if (!parsed.success) fail("INVALID");
    const request = parsed.data;
    const policy = await readPolicy(this.ports, access);
    const curator = policy.curator;
    if (!curator || curator.scheduleId !== request.scheduleId) fail("DENIED");
    const currentRun = async () => {
      await assertAccess(access);
      const currentPolicy = await readPolicy(this.ports, access);
      if (currentPolicy.revision !== policy.revision || !currentPolicy.curator) fail("DENIED");
      const schedule = await this.ports.readSchedule(access, request.scheduleId);
      if (
        !schedule ||
        schedule.id !== request.scheduleId ||
        !schedule.enabled ||
        schedule.projectId !== access.projectId ||
        schedule.purpose !== "skill-curator"
      )
        fail("DENIED");
      await this.ports.assertScheduledRun(access, request);
      await assertAccess(access);
    };
    await currentRun();
    const skills = await this.ports.listSkills(access);
    const observations = await this.ports.readEffectiveness(access);
    const candidates = skills.items.filter(maintained);
    if (skills.items.length > 512 || observations.items.length > 512 || candidates.length > 32)
      fail("LIMIT");
    const snapshot: EvidenceSnapshot = {
      documents: candidates.map((skill) => ({
        ref: skill.skillName,
        revision: skill.revision,
        text: JSON.stringify({
          content: skill.content,
          observations: observations.items.filter(
            (row) => row.skillName === skill.skillName && row.revision === skill.revision,
          ),
        }),
      })),
      current: async () => {
        await currentRun();
        return (await skills.current()) && (await observations.current());
      },
    };
    await assertSnapshot(access, snapshot);
    if (!candidates.length) return [];
    const review = await runLearner({
      ports: this.ports,
      access,
      purpose: "curator",
      learner: request.learner,
      consentId: request.consentId,
      snapshot,
      focus: "Propose consolidation or reversible archival where evidence supports it.",
      disclosure: "skill-maintenance",
      instructions: CURATOR_INSTRUCTIONS,
    });
    const parsedOutput = MaintenanceSchema.safeParse(review.output);
    if (!parsedOutput.success) fail("INVALID");
    const proposals = parsedOutput.data.proposals;
    const names = new Set<string>();
    for (const proposal of proposals) {
      const skill = candidates.find(
        (row) => row.skillName === proposal.skillName && row.revision === proposal.baseRevision,
      );
      if (!skill || names.has(proposal.skillName)) fail("DENIED");
      names.add(proposal.skillName);
      assertPlainOutput(proposal.rationale, this.ports.scanContent(proposal.rationale));
      if (proposal.action === "patch") {
        assertPlainOutput(proposal.patch, this.ports.scanContent(proposal.patch));
        if (
          !proposal.patch.startsWith("--- a/SKILL.md\n+++ b/SKILL.md\n@@ ") ||
          /\n(?:---|\+\+\+) /u.test(proposal.patch.slice(proposal.patch.indexOf("@@ ")))
        )
          fail("INVALID");
      }
      if (
        proposal.action === "archive" &&
        !archivable(skill, observations.items, curator.minimumIdleDays, this.ports.now())
      )
        fail("DENIED");
    }
    const receipts: ProposalReceipt[] = [];
    for (const proposal of proposals) {
      await assertSnapshot(access, snapshot);
      // Re-read the canonical catalog immediately before each proposal: an owner pin is authoritative.
      const latest = await this.ports.listSkills(access);
      const skill = latest.items.find(
        (row) => row.skillName === proposal.skillName && row.revision === proposal.baseRevision,
      );
      if (!skill || !maintained(skill)) fail("DENIED");
      await assertSnapshot(access, latest);
      await review.assertConsent();
      await assertSnapshot(access, snapshot);
      await assertAccess(access, true);
      const observationEvidence = observations.items
        .filter(
          (row) => row.skillName === proposal.skillName && row.revision === proposal.baseRevision,
        )
        .flatMap((row) => row.evidence);
      const evidence = [...sourceEvidence(snapshot), ...observationEvidence];
      receipts.push(
        await this.ports.submitSkillProposal({
          ...proposal,
          scope: "project",
          origin: "curator",
          evidence,
          proposedBy: { agentId: request.learner.agentId, projectId: access.projectId },
        }),
      );
      await assertSnapshot(access, snapshot);
    }
    return receipts;
  }
}
