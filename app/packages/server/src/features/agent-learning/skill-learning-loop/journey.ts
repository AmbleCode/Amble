import { z } from "zod";
import {
  fail,
  type JourneyEntry,
  type LearnedMemory,
  type LearnedSkill,
  type LearningAccess,
  type LearningLoopPorts,
  type ProposalReceipt,
} from "./contracts.js";
import { assertAccess, assertOwner, assertSnapshot } from "./service.js";
import { assertPlainOutput } from "./safety.js";

const RemovalSchema = z.strictObject({
  kind: z.enum(["skill", "memory"]),
  id: z.string().min(1).max(200),
  expectedRevision: z.string().min(1).max(200).optional(),
  rationale: z.string().min(1).max(1000),
});

/** Read model over existing queues/catalog/Memory. No learning history or decision store. */
export class LearningJourneyService {
  constructor(private readonly ports: LearningLoopPorts) {}

  async list(access: LearningAccess): Promise<JourneyEntry[]> {
    await assertAccess(access);
    const proposals = await this.ports.listProposals(access);
    await assertSnapshot(access, proposals);
    const skills = await this.ports.listSkills(access);
    await assertSnapshot(access, skills);
    const memories = await this.ports.listMemories(access);
    await assertSnapshot(access, memories);
    if (proposals.items.length + skills.items.length + memories.items.length > 1536) fail("LIMIT");
    const entries: JourneyEntry[] = [];
    // Project only a summary; content is read through explicit inspect, under the same source authority.
    for (const [kind, rows] of [
      ["proposal", proposals.items],
      ["skill", skills.items],
      ["memory", memories.items],
    ] as const) {
      for (const row of rows)
        entries.push({
          kind,
          id: row.id,
          title: row.title,
          createdAt: row.createdAt,
          evidence: structuredClone(row.evidence),
          status: row.status,
        });
    }
    await assertSnapshot(access, proposals);
    await assertSnapshot(access, skills);
    await assertSnapshot(access, memories);
    return entries.sort(
      (a, b) =>
        b.createdAt.localeCompare(a.createdAt) ||
        a.kind.localeCompare(b.kind) ||
        a.id.localeCompare(b.id),
    );
  }

  async inspect(
    access: LearningAccess,
    kind: "skill" | "memory" | "proposal",
    id: string,
  ): Promise<JourneyEntry | LearnedSkill | LearnedMemory> {
    await assertAccess(access);
    if (!id || id.length > 200) fail("INVALID");
    if (kind === "skill") {
      const snapshot = await this.ports.listSkills(access);
      const row = snapshot.items.find((item) => item.id === id);
      await assertSnapshot(access, snapshot);
      if (!row) fail("NOT_FOUND");
      return structuredClone(row);
    }
    if (kind === "memory") {
      const snapshot = await this.ports.listMemories(access);
      const row = snapshot.items.find((item) => item.id === id);
      await assertSnapshot(access, snapshot);
      if (!row) fail("NOT_FOUND");
      return structuredClone(row);
    }
    const row = (await this.list(access)).find((item) => item.kind === kind && item.id === id);
    if (!row) fail("NOT_FOUND");
    return row;
  }

  async requestRemoval(access: LearningAccess, input: unknown): Promise<ProposalReceipt> {
    await assertAccess(access, true);
    assertOwner(access);
    const parsed = RemovalSchema.safeParse(input);
    if (!parsed.success) fail("INVALID");
    const request = parsed.data;
    assertPlainOutput(request.rationale, this.ports.scanContent(request.rationale));
    const evidence = [{ kind: "journey", ref: `${request.kind}:${request.id}` }];
    if (request.kind === "skill") {
      const snapshot = await this.ports.listSkills(access);
      const row = snapshot.items.find((item) => item.id === request.id);
      await assertSnapshot(access, snapshot);
      if (!row) fail("NOT_FOUND");
      if (row.pinned) fail("DENIED");
      if (row.revision !== request.expectedRevision) fail("STALE");
      await assertAccess(access, true);
      const receipt = await this.ports.submitSkillProposal({
        action: "archive",
        skillName: row.skillName,
        scope: row.scope,
        baseRevision: row.revision,
        rationale: request.rationale,
        evidence,
        origin: "agent",
        proposedBy: { agentId: access.agentId, projectId: access.projectId },
      });
      await assertAccess(access);
      return receipt;
    }
    const snapshot = await this.ports.listMemories(access);
    const row = snapshot.items.find((item) => item.id === request.id);
    await assertSnapshot(access, snapshot);
    if (!row) fail("NOT_FOUND");
    await assertAccess(access, true);
    const receipt = await this.ports.submitMemoryProposal({
      op: "remove",
      scope: row.scope,
      text: row.text,
      match: row.text,
      rationale: request.rationale,
      evidence,
    });
    await assertAccess(access);
    return receipt;
  }
}
