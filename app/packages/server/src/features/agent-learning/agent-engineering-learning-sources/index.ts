import { createHash } from "node:crypto";
import type { AgentManager, ManagedAgent } from "../../../server/agent/agent-manager.js";
import type {
  OrchestrationSkills,
  SkillCatalogProject,
} from "../../../server/orchestration-skills/index.js";
import type { BotsLearningService } from "../../agent-session/bots/learning/index.js";
import type { BotsKnowledgeAccess } from "../../agent-session/bots/knowledge/index.js";
import type { RunEvidenceRecord } from "../../verification/run-evidence/index.js";
import type { SkillVersion } from "../skill-effectiveness/index.js";
import type {
  LearningProjectAccess,
  LearningMessageSource,
  LearningRunSource,
} from "../agent-engineering-learning/index.js";
import type { AgentTimelineRow } from "../../../server/agent/agent-manager.js";
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
export interface AgentEngineeringLearningSourcesPorts {
  agents: Pick<AgentManager, "getAgent" | "readCommittedTimeline" | "getSongRunIdentity">;
  learning?: Pick<
    BotsLearningService,
    "readPublishedVersion" | "inspectDeliveryMetadata" | "readRunDeliveryMetadata"
  > &
    Partial<Pick<BotsLearningService, "readPublishedVersionProof">>;
  skills: Pick<OrchestrationSkills, "readCatalogConfiguration">;
  songAccess(access: LearningProjectAccess, agentId: string): Promise<BotsKnowledgeAccess | null>;
  authorizeAgent(access: LearningProjectAccess, agentId: string): Promise<boolean>;
  agentIds(access: LearningProjectAccess): Promise<string[]>;
  catalogProject(access: LearningProjectAccess): Promise<SkillCatalogProject>;
  run(
    access: LearningProjectAccess,
    runId: string,
  ): Promise<{
    record: RunEvidenceRecord;
    nativeRunToken: string | null;
    nativeTurnId?: string | null;
    taskCategory: string | null;
    elapsedMs: number | null;
  } | null>;
  check(
    access: LearningProjectAccess,
    receiptId: string,
  ): Promise<{
    id: string;
    revision: string;
    sourceRevision: string;
    resultRevision: string;
  } | null>;
}
export function learningMessageRevision(epoch: string, row: AgentTimelineRow) {
  return hash([epoch, row.seq, row.timestamp, row.providerMessageId ?? null, row.item]);
}
const object = (value: unknown): Record<string, unknown> | null =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
function structured(value: unknown): Record<string, unknown> | null {
  if (typeof value === "string") {
    if (value.length > 65_536) return null;
    try {
      return structured(JSON.parse(value));
    } catch {
      return null;
    }
  }
  const data = object(value);
  return data ? (object(data.structuredContent) ?? data) : null;
}
type LearningRunLookup = NonNullable<
  Awaited<ReturnType<AgentEngineeringLearningSourcesPorts["run"]>>
>;
type DeliveryMetadata = Awaited<
  ReturnType<
    NonNullable<AgentEngineeringLearningSourcesPorts["learning"]>["readRunDeliveryMetadata"]
  >
>;
type SkillObservations = Map<string, LearningRunSource["skills"][number]>;
function selectedTurnId(
  run: LearningRunLookup,
  native: ReturnType<AgentManager["getSongRunIdentity"]>,
) {
  return run.nativeTurnId ?? (native?.runToken === run.nativeRunToken ? native?.turnId : null);
}
function sameRunBinding(
  before: LearningRunLookup,
  after: LearningRunLookup | null,
  turnId: string,
  live: ReturnType<AgentManager["getSongRunIdentity"]>,
) {
  if (
    !after ||
    after.nativeRunToken !== before.nativeRunToken ||
    selectedTurnId(after, live) !== turnId
  )
    return false;
  return (
    hash([after.record.scope, after.record.currentSource, after.record.run?.producer]) ===
    hash([before.record.scope, before.record.currentSource, before.record.run?.producer])
  );
}
function isLoadedOutput(output: Record<string, unknown>, version: SkillVersion) {
  if (output.type === "skill")
    return (
      object(output.skill)?.id === version.id && object(output.skill)?.digest === version.digest
    );
  return output.type === "file" && output.skillId === version.id;
}
function captureAgentCurrent(before: ManagedAgent, read: () => ManagedAgent | null) {
  const fields = (agent: ManagedAgent) => [
    agent.id,
    agent.provider,
    agent.cwd,
    agent.workspaceId,
    agent.config,
    agent.persistence,
  ];
  const identity = hash(fields(before));
  return () => {
    const after = read();
    return (
      !!after &&
      after.config === before.config &&
      after.session === before.session &&
      hash(fields(after)) === identity
    );
  };
}
function inspectLoadedRow(
  row: AgentTimelineRow,
  nativeTurnId: string,
  snapshots: DeliveryMetadata,
  skills: SkillObservations,
) {
  const call = row.item;
  if (
    row.turnId !== nativeTurnId ||
    call.type !== "tool_call" ||
    call.status !== "completed" ||
    call.error !== null ||
    !/(?:^|__)copilotkit_(?:load_skill|read_skill_file)$/.test(call.name) ||
    call.detail.type !== "unknown"
  )
    return;
  const input = object(call.detail.input),
    output = structured(call.detail.output);
  if (
    !input ||
    !output ||
    typeof input.snapshot_id !== "string" ||
    typeof input.skill_name !== "string"
  )
    return;
  const snapshot = snapshots.find((item) => item.id === input.snapshot_id);
  const version = snapshot?.skills.find((item) => item.id === input.skill_name);
  if (!version || output.snapshotId !== snapshot?.id) return;
  const loaded = isLoadedOutput(output, version);
  if (loaded) {
    const observation = skills.get(hash(version));
    if (observation) observation.loaded = true;
  }
}
export function createAgentEngineeringLearningSources(ports: AgentEngineeringLearningSourcesPorts) {
  const current = async (access: LearningProjectAccess) => {
    if (!access.current() || !(await access.authorize()) || !access.current())
      throw new Error("AGENT_ENGINEERING_DENIED");
  };
  const agent = async (access: LearningProjectAccess, id: string) => {
    await current(access);
    if (!(await ports.authorizeAgent(access, id))) throw new Error("AGENT_ENGINEERING_DENIED");
    const selected = ports.agents.getAgent(id);
    if (!selected) return null;
    await current(access);
    return selected;
  };
  const readEvaluationVersion = async (access: LearningProjectAccess, version: SkillVersion) => {
    await current(access);
    if (ports.learning) {
      const ids = await ports.agentIds(access);
      await current(access);
      if (ids.length > 512) throw new Error("SKILL_EFFECTIVENESS_LIMIT");
      for (const id of ids) {
        if (!(await ports.authorizeAgent(access, id))) continue;
        const song = await ports.songAccess(access, id);
        await current(access);
        if (!song) continue;
        let skill;
        try {
          skill = await ports.learning.readPublishedVersion(song, id, version.id);
        } catch {
          await current(access);
          continue;
        }
        await current(access);
        if (
          skill &&
          skill.digest === version.digest &&
          String(skill.publishedAt) === version.version
        )
          return {
            skill: version,
            withdrawn: skill.withdrawn,
            files: [
              { path: "SKILL.md", content: skill.content },
              ...(skill.files ?? []).map(({ path, content }) => ({ path, content })),
            ],
          };
      }
    }
    const project = await ports.catalogProject(access);
    await current(access);
    if (project.projectId !== access.projectId) return null;
    const catalog = await ports.skills
      .readCatalogConfiguration(version.id, project, async () => {
        await current(access);
        return true;
      })
      .catch(() => null);
    await current(access);
    // Only the real current content revision is retained by this owner. No fictitious catalog history.
    return catalog &&
      catalog.complete &&
      catalog.revision === version.version &&
      catalog.packageDigest === version.digest
      ? {
          skill: version,
          withdrawn: false,
          files: catalog.files.map(({ path, content }) => ({ path, content })),
        }
      : null;
  };
  const readLoadedEvidence = async (
    access: LearningProjectAccess,
    runId: string,
    run: LearningRunLookup,
    snapshots: DeliveryMetadata,
    skills: SkillObservations,
  ) => {
    const agentId = run.record.scope.agentId;
    const nativeTurnId = selectedTurnId(run, ports.agents.getSongRunIdentity(agentId));
    if (nativeTurnId) {
      const timeline = await ports.agents.readCommittedTimeline(agentId);
      await current(access);
      for (const row of timeline.rows) inspectLoadedRow(row, nativeTurnId, snapshots, skills);
      const after = await ports.run(access, runId);
      await current(access);
      if (!sameRunBinding(run, after, nativeTurnId, ports.agents.getSongRunIdentity(agentId)))
        throw new Error("SKILL_EFFECTIVENESS_EVIDENCE_CHANGED");
    }
  };
  return {
    async readSelectedMessage(
      access: LearningProjectAccess,
      conversationId: string,
      messageId: string,
    ): Promise<LearningMessageSource | null> {
      const selected = await agent(access, conversationId);
      if (!selected) return null;
      const identity = hash([
        selected.id,
        selected.provider,
        selected.cwd,
        selected.workspaceId,
        selected.config,
        selected.persistence,
      ]);
      const session = "session" in selected ? selected.session : null;
      const snapshot = await ports.agents.readCommittedTimeline(conversationId);
      await current(access);
      const after = ports.agents.getAgent(conversationId);
      if (
        !after ||
        after.config !== selected.config ||
        ("session" in after ? after.session : null) !== session ||
        hash([
          after.id,
          after.provider,
          after.cwd,
          after.workspaceId,
          after.config,
          after.persistence,
        ]) !== identity ||
        !(await ports.authorizeAgent(access, conversationId))
      )
        return null;
      const row = snapshot.rows.find(
        (candidate) =>
          (candidate.item.type === "user_message" || candidate.item.type === "assistant_message") &&
          (candidate.item.messageId === messageId || candidate.providerMessageId === messageId),
      );
      if (
        !row ||
        (row.item.type !== "user_message" && row.item.type !== "assistant_message") ||
        !row.item.text.trim() ||
        Buffer.byteLength(row.item.text) > 65_536 ||
        !Number.isFinite(Date.parse(row.timestamp))
      )
        return null;
      return {
        id: messageId,
        conversationId,
        provider: selected.provider,
        role: row.item.type === "user_message" ? "user" : "assistant",
        text: row.item.text,
        timestamp: row.timestamp,
        revision: learningMessageRevision(snapshot.epoch, row),
        sourceRevision: null,
      };
    },
    async readSelectedCheck(access: LearningProjectAccess, id: string) {
      await current(access);
      const value = await ports.check(access, id);
      await current(access);
      return value;
    },
    readEvaluationVersion,
    async capturePublicationCurrent(
      access: LearningProjectAccess,
      version: SkillVersion,
      withdrawn: boolean,
    ) {
      await current(access);
      const learning = ports.learning;
      if (!learning?.readPublishedVersionProof) return null;
      const ids = await ports.agentIds(access);
      await current(access);
      if (ids.length > 512) throw new Error("SKILL_EFFECTIVENESS_LIMIT");
      for (const id of ids) {
        const selected = await agent(access, id);
        if (!selected) continue;
        const agentCurrent = captureAgentCurrent(selected, () => ports.agents.getAgent(id));
        const song = await ports.songAccess(access, id);
        await current(access);
        if (!song) continue;
        let proof: Awaited<ReturnType<BotsLearningService["readPublishedVersionProof"]>>;
        try {
          proof = await learning.readPublishedVersionProof(song, id, version.id);
        } catch {
          await current(access);
          continue;
        }
        await current(access);
        if (
          !proof ||
          proof.skill.digest !== version.digest ||
          String(proof.skill.publishedAt) !== version.version ||
          proof.skill.withdrawn !== withdrawn
        )
          continue;
        const bound = () =>
          !access.signal?.aborted && access.current() && agentCurrent() && proof.current();
        return bound() ? bound : null;
      }
      // The catalog has no synchronous selected-package proof; do not manufacture one.
      return null;
    },
    async readPublication(access: LearningProjectAccess, version: SkillVersion) {
      const selected = await readEvaluationVersion(access, version);
      return selected ? { ...selected.skill, withdrawn: selected.withdrawn } : null;
    },
    async readRun(access: LearningProjectAccess, runId: string): Promise<LearningRunSource | null> {
      await current(access);
      const run = await ports.run(access, runId);
      await current(access);
      if (
        !run ||
        run.record.scope.projectId !== access.projectId ||
        run.record.scope.runId !== runId ||
        !run.nativeRunToken ||
        !ports.learning
      )
        return null;
      const agentId = run.record.scope.agentId;
      const selected = await agent(access, agentId);
      if (!selected) return null;
      const owner = await ports.songAccess(access, agentId);
      if (!owner) return null;
      const snapshots = await ports.learning.readRunDeliveryMetadata(
        owner,
        agentId,
        run.nativeRunToken,
      );
      await current(access);
      const skills = new Map<string, LearningRunSource["skills"][number]>();
      for (const snapshot of snapshots)
        for (const skill of snapshot.skills)
          skills.set(hash(skill), {
            skill: { id: skill.id, version: skill.version, digest: skill.digest },
            selected: true,
            loaded: false,
            observedUse: false,
          });
      await readLoadedEvidence(access, runId, run, snapshots, skills);
      await current(access);
      return {
        record: run.record,
        skills: [...skills.values()],
        taskCategory: run.taskCategory ?? "unknown",
        corrections: null,
        elapsedMs: run.elapsedMs,
      };
    },
  };
}
