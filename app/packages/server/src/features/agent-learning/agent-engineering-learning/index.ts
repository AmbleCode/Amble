import {
  MEMORY_SCOPE_OWNERS,
  MEMORY_SCOPE_OWNER_EMIT,
  REPOSITORY_MEMORY_OWNERS,
  REPOSITORY_MEMORY_OWNER_EMIT,
} from "@getpaseo/protocol/lyre-wire-names";
import {
  BriefSchema,
  BRIEF_MAX_BYTES,
  DecisionSchema,
  emptyBrief,
  type Decision,
} from "@getpaseo/protocol/project-memory";
import { z } from "zod";
import {
  ProjectLessonsService,
  ProjectLessonsStateSchema,
  type LessonEvidence,
} from "../../knowledge-and-memory/project-lessons/index.js";
import {
  SkillEffectivenessService,
  SkillEffectivenessStateSchema,
  createSkillVersionEvaluator,
  type SkillObservation,
  type SkillEffectivenessAccess,
} from "../skill-effectiveness/index.js";
import { learningFile, fingerprint, authorize } from "./storage.js";
import {
  selectedMessageEvidence,
  type AgentEngineeringLearningPorts,
  type LearningProjectAccess,
} from "./contracts.js";
import { createProjectMemoryChanges, type MemoryMutationInput } from "./memory-changes.js";
export type {
  AgentEngineeringLearningPorts,
  LearningProjectAccess,
  LearningMessageSource,
  LearningRunSource,
} from "./contracts.js";
export { selectedMessageEvidence } from "./contracts.js";
export type { BotMemoryPorts } from "./memory-changes.js";
export { createProjectSkillEffectivenessSession } from "./session.js";

const ScopeSchema = z.strictObject({
  owner: z.enum(MEMORY_SCOPE_OWNERS),
  version: z.literal(1),
  scope: z.enum(["worktree", "repository", "off"]),
});
const RepositorySchema = z
  .strictObject({
    owner: z.enum(REPOSITORY_MEMORY_OWNERS),
    version: z.literal(1),
    entries: z
      .array(
        z.strictObject({
          decision: DecisionSchema.refine((row) => row.kind !== "question" && row.id.length <= 80),
          provenance: z.strictObject({
            sourceWorktree: z
              .string()
              .min(1)
              .max(200)
              .refine(
                (value) =>
                  !Array.from(value).some(
                    (character) =>
                      character === "/" ||
                      character === "\\" ||
                      character.charCodeAt(0) < 32 ||
                      character.charCodeAt(0) === 127,
                  ),
              ),
            authorAgent: z.string().min(1).max(200).nullable(),
            savedAt: z.string().datetime(),
            basedOnRevision: z.string().min(1).max(1000).nullable(),
          }),
        }),
      )
      .max(40),
  })
  .refine(
    (row) => new Set(row.entries.map((item) => item.decision.id)).size === row.entries.length,
  );
const key = (row: Pick<Decision, "title" | "kind">) =>
  `${row.kind}:${row.title.trim().toLocaleLowerCase("en-US")}`;
type DecisionSource = { kind: "local" } | { kind: "repository"; id: string };

function verificationStatus(
  row: import("../../verification/run-evidence/index.js").RunEvidenceRecord["checks"][number],
): SkillObservation["verification"][number]["status"] {
  if (row.freshness === "stale") return "stale";
  if (row.status === "failed") return "failed";
  if (row.status === "passed" && row.structured && row.freshness === "current") return "passed";
  return "unavailable";
}
function usageCoverage(
  record: import("../../verification/run-evidence/index.js").RunEvidenceRecord,
): SkillObservation["usage"]["coverage"] {
  if (!record.usage) return "unavailable";
  return record.usage.missingCoverage ? "partial" : "complete";
}
/** Production composition for durable reviewed lessons/outcomes; no orchestration or provider execution. */
export function createAgentEngineeringLearning(ports: AgentEngineeringLearningPorts) {
  const briefFile = learningFile("project-brief.json", BriefSchema, emptyBrief, BRIEF_MAX_BYTES);
  const scopeFile = learningFile(
    "memory-scope.json",
    ScopeSchema,
    (): z.infer<typeof ScopeSchema> => ({
      owner: MEMORY_SCOPE_OWNER_EMIT,
      version: 1,
      scope: "worktree",
    }),
    4096,
  );
  const repositoryFile = learningFile(
    "repository-brief.json",
    RepositorySchema,
    (): z.infer<typeof RepositorySchema> => ({
      owner: REPOSITORY_MEMORY_OWNER_EMIT,
      version: 1,
      entries: [],
    }),
    BRIEF_MAX_BYTES,
  );
  const lessonsFile = learningFile(
    "project-lessons.json",
    ProjectLessonsStateSchema,
    (): z.infer<typeof ProjectLessonsStateSchema> => ({ version: 1, revision: 0, lessons: [] }),
  );
  const outcomesFile = learningFile(
    "skill-effectiveness.json",
    SkillEffectivenessStateSchema,
    (): z.infer<typeof SkillEffectivenessStateSchema> => ({
      version: 1,
      revision: 0,
      outcomes: [],
    }),
  );
  const project = async (projectId: string) => {
    const access = await ports.resolveProject(projectId);
    if (!access || access.projectId !== projectId) throw new Error("AGENT_ENGINEERING_DENIED");
    await authorize(access);
    return access;
  };
  const currentEvidence = async (
    access: LearningProjectAccess,
    ref: LessonEvidence,
  ): Promise<LessonEvidence | null> => {
    await authorize(access);
    if (ref.projectId !== access.projectId) return null;
    const local = await briefFile.load(access);
    const scope = await scopeFile.load(access);
    if (
      !local.data.recall ||
      scope.data.scope === "off" ||
      (ref.conversationId && local.data.blockedConversations.includes(ref.conversationId))
    )
      return null;
    if (ref.kind === "verification") {
      const check = await ports.readSelectedCheck(access, ref.id);
      await authorize(access);
      return check
        ? {
            id: check.id,
            projectId: access.projectId,
            conversationId: null,
            provider: null,
            messageId: null,
            revision: check.revision,
            sourceRevision: check.sourceRevision,
            resultRevision: check.resultRevision,
            kind: "verification",
          }
        : null;
    }
    if (!ref.conversationId || !ref.messageId) return null;
    const source = await ports.readSelectedMessage(access, ref.conversationId, ref.messageId);
    await authorize(access);
    return source ? selectedMessageEvidence(access.projectId, source) : null;
  };
  const mergeDecisions = (
    localDecisions: Decision[],
    sharedEntries: z.infer<typeof RepositorySchema>["entries"],
  ) => {
    const source = new Map<string, DecisionSource>();
    const decisions = [...localDecisions];
    for (const row of decisions) source.set(row.id, { kind: "local" });
    const winners = new Map<string, z.infer<typeof RepositorySchema>["entries"][number]>();
    for (const entry of sharedEntries) {
      const previous = winners.get(key(entry.decision));
      if (
        !previous ||
        Date.parse(entry.provenance.savedAt) > Date.parse(previous.provenance.savedAt) ||
        (entry.provenance.savedAt === previous.provenance.savedAt &&
          entry.decision.id > previous.decision.id)
      )
        winners.set(key(entry.decision), entry);
    }
    for (const entry of winners.values())
      if (!decisions.some((row) => key(row) === key(entry.decision))) {
        let id = `repository:${entry.decision.id}`;
        while (source.has(id)) id = `repository:${id}`;
        decisions.push({ ...entry.decision, id });
        source.set(id, { kind: "repository", id: entry.decision.id });
      }
    return { source, decisions };
  };
  const loadMemory = async (access: LearningProjectAccess) => {
    const local = await briefFile.load(access);
    const preference = await scopeFile.load(access);
    const scope = preference.data.scope;
    const repository = scope === "repository" ? await ports.resolveRepository?.(access) : undefined;
    if (scope === "repository" && (!repository || repository.access.projectId !== access.projectId))
      throw new Error("PROJECT_LESSONS_MEMORY_UNAVAILABLE");
    const shared = repository ? await repositoryFile.load(repository.access) : null;
    const { source, decisions } = mergeDecisions(local.data.decisions, shared?.data.entries ?? []);
    await authorize(access);
    return {
      local,
      preference,
      repository,
      shared,
      source,
      decisions,
      revision: fingerprint([
        local.revision,
        preference.revision,
        shared?.revision ?? null,
        repository?.access.root ?? null,
      ]),
      enabled: scope !== "off" && local.data.recall,
    };
  };
  const memoryDecision = (row: Decision) => ({
    id: row.id,
    title: row.title,
    text: row.text,
    revision: fingerprint(row),
    recall: row.recall,
  });
  const mutateMemory = async (
    access: LearningProjectAccess,
    expected: string,
    input: Omit<MemoryMutationInput, "evidence"> & { evidence?: LessonEvidence[] },
  ) => {
    const memory = await loadMemory(access);
    if (memory.revision !== expected) throw new Error("PROJECT_LESSONS_DECISION_CHANGED");
    if (!memory.enabled) throw new Error("PROJECT_LESSONS_MEMORY_OFF");
    for (const ref of input.evidence ?? [])
      if (fingerprint(await currentEvidence(access, ref)) !== fingerprint(ref))
        throw new Error("PROJECT_LESSONS_EVIDENCE_CHANGED");
    const time = new Date(ports.now?.() ?? Date.now()).toISOString();
    let local = [...memory.local.data.decisions];
    let entries = [...(memory.shared?.data.entries ?? [])];
    const disable = new Set(input.disableDecisionIds);
    local = local.map((row) =>
      disable.has(row.id) ? { ...row, recall: false, updatedAt: time } : row,
    );
    entries = entries.map((entry) =>
      [...disable].some((id) => {
        const origin = memory.source.get(id);
        return origin?.kind === "repository" && origin.id === entry.decision.id;
      })
        ? { ...entry, decision: { ...entry.decision, recall: false, updatedAt: time } }
        : entry,
    );
    let targetId = input.id;
    const updateTarget = () => {
      if (input.id && input.title && input.text) {
        const existing = memory.decisions.find((row) => row.id === input.id);
        if (
          existing &&
          (existing.text !== input.text || existing.title !== input.title) &&
          input.replaceDecisionId !== existing.id
        )
          throw new Error("PROJECT_LESSONS_DECISION_CHANGED");
        if (
          !existing &&
          memory.decisions.some(
            (row) =>
              row.kind === "decision" &&
              row.title.trim().toLocaleLowerCase("en-US") ===
                input.title!.trim().toLocaleLowerCase("en-US"),
          )
        )
          throw new Error("PROJECT_LESSONS_CONFLICT_REVIEW_REQUIRED");
        const id = input.id,
          title = input.title,
          text = input.text;
        const buildDecision = (): Decision => {
          return existing
            ? {
                ...existing,
                title,
                text,
                recall: true,
                updatedAt: input.replaceDecisionId ? time : existing.updatedAt,
              }
            : {
                id,
                kind: "decision",
                title,
                text,
                recall: true,
                createdAt: time,
                updatedAt: time,
                origin: {
                  method: "explicit-save",
                  conversationId:
                    input.evidence?.[0]?.conversationId ?? input.originConversationId ?? null,
                  provider: input.evidence?.[0]?.provider ?? null,
                },
              };
        };
        const decision = buildDecision();
        const origin = memory.source.get(input.id);
        if (origin?.kind === "repository") {
          entries = entries.map((entry) =>
            entry.decision.id === origin.id
              ? { ...entry, decision: { ...decision, id: origin.id } }
              : entry,
          );
        } else if (!existing && memory.preference.data.scope === "repository") {
          if (!memory.repository) throw new Error("PROJECT_LESSONS_MEMORY_UNAVAILABLE");
          entries.push({
            decision,
            provenance: {
              sourceWorktree: memory.repository.worktreeLabel,
              authorAgent: null,
              savedAt: time,
              basedOnRevision: memory.shared?.revision ?? null,
            },
          });
          targetId = `repository:${decision.id}`;
        } else local = [...local.filter((row) => row.id !== decision.id), decision];
      }
    };
    updateTarget();
    const localChanged = fingerprint(local) !== fingerprint(memory.local.data.decisions);
    const sharedChanged = fingerprint(entries) !== fingerprint(memory.shared?.data.entries ?? []);
    if (localChanged && sharedChanged) throw new Error("PROJECT_LESSONS_MEMORY_CONFLICT");
    const beforeWrite = async () => {
      const latest = await loadMemory(access);
      if (latest.revision !== expected || !latest.enabled)
        throw new Error("PROJECT_LESSONS_DECISION_CHANGED");
      for (const ref of input.evidence ?? [])
        if (fingerprint(await currentEvidence(access, ref)) !== fingerprint(ref))
          throw new Error("PROJECT_LESSONS_EVIDENCE_CHANGED");
      await input.authorizeWrite?.();
    };
    const persist = async () => {
      // Reusing an unchanged decision still needs current consent, revision and evidence.
      if (!localChanged && !sharedChanged) await beforeWrite();
      if (localChanged)
        await briefFile.save(
          access,
          { ...memory.local.data, decisions: local },
          memory.local.revision,
          beforeWrite,
        );
      if (sharedChanged && memory.repository && memory.shared)
        await repositoryFile.save(
          memory.repository.access,
          { ...memory.shared.data, entries },
          memory.shared.revision,
          beforeWrite,
        );
      const saved = await loadMemory(access);
      if (!saved.enabled) throw new Error("PROJECT_LESSONS_MEMORY_OFF");
      if (!localChanged && !sharedChanged && saved.revision !== expected)
        throw new Error("PROJECT_LESSONS_DECISION_CHANGED");
      return input.id ? saved.decisions.find((row) => row.id === targetId) : undefined;
    };
    return persist();
  };
  // COMPAT(songChordsMemory): bot Memory proposals apply through this same loader and mutation path.
  const memoryChanges = ports.botMemory
    ? createProjectMemoryChanges({
        ports: ports.botMemory,
        project,
        loadMemory,
        mutateMemory,
        fingerprint,
      })
    : undefined;
  const lessons = new ProjectLessonsService({
    ...(memoryChanges ? { memoryChanges } : {}),
    load: async (projectId) =>
      lessonsFile.load(await project(projectId)).then((value) => value.data),
    save: async (projectId, next, revision) => {
      const access = await project(projectId);
      const current = await lessonsFile.load(access);
      if (current.data.revision !== revision) throw new Error("PROJECT_LESSONS_REVIEW_CHANGED");
      await lessonsFile.save(access, next, current.revision);
    },
    readEvidence: async (access, ref) => currentEvidence(await project(access.projectId), ref),
    readMemory: async (access) => {
      const memory = await loadMemory(await project(access.projectId));
      return {
        revision: memory.revision,
        enabled: memory.enabled,
        decisions: memory.decisions.map(memoryDecision),
      };
    },
    saveDecision: async (access, input, expected) => {
      const result = await mutateMemory(await project(access.projectId), expected, input);
      if (!result) throw new Error("PROJECT_LESSONS_DECISION_CHANGED");
      return memoryDecision(result);
    },
    disableDecisions: async (access, ids, expected) => {
      await mutateMemory(await project(access.projectId), expected, { disableDecisionIds: ids });
    },
    now: ports.now,
  });
  const evaluationAccess = async (
    original: SkillEffectivenessAccess,
  ): Promise<LearningProjectAccess> => {
    const base = await project(original.projectId);
    return {
      ...base,
      signal: original.signal,
      current: () => !original.signal?.aborted && base.current(),
      authorize: async () =>
        !original.signal?.aborted &&
        (await original.authorize()) &&
        (await base.authorize()) &&
        !original.signal?.aborted &&
        base.current(),
    };
  };
  const evaluator = ports.evaluation
    ? createSkillVersionEvaluator({
        admit: async (access, baseline, candidate, selection) =>
          ports.evaluation!.admit(await evaluationAccess(access), baseline, candidate, selection),
        assertCurrent: async (access, admission) =>
          ports.evaluation!.assertCurrent(await evaluationAccess(access), admission),
      })
    : undefined;
  const effectiveness = new SkillEffectivenessService({
    load: async (projectId) =>
      outcomesFile.load(await project(projectId)).then((value) => value.data),
    save: async (projectId, next, revision) => {
      const access = await project(projectId);
      const current = await outcomesFile.load(access);
      if (current.data.revision !== revision)
        throw new Error("SKILL_EFFECTIVENESS_EVIDENCE_CHANGED");
      await outcomesFile.save(access, next, current.revision);
    },
    readPublication: async (access, skill) =>
      ports.readPublication(await project(access.projectId), skill),
    ...(ports.capturePublicationCurrent
      ? {
          capturePublicationCurrent: async (access, skill, withdrawn) =>
            ports.capturePublicationCurrent!(await project(access.projectId), skill, withdrawn),
        }
      : {}),
    observeRun: async (access, runId, skill): Promise<SkillObservation | null> => {
      const bound = await project(access.projectId);
      const source = await ports.readRun(bound, runId);
      await authorize(bound);
      if (
        !source ||
        source.record.scope.projectId !== access.projectId ||
        source.record.scope.runId !== runId ||
        !source.record.run ||
        source.record.run.freshness !== "current"
      )
        return null;
      const selected = source.skills.find(
        (row) =>
          row.skill.id === skill.id &&
          row.skill.version === skill.version &&
          row.skill.digest === skill.digest,
      );
      if (!selected) return null;
      const { record } = source;
      return {
        runId,
        runRevision: fingerprint({
          scope: record.scope,
          source: record.currentSource,
          run: record.run,
          checks: record.checks,
          usage: record.usage,
          selected,
          corrections: source.corrections,
        }),
        sourceRevision: record.currentSource.revision ?? "unknown",
        taskCategory: source.taskCategory,
        provider: record.run!.producer.provider,
        model: record.run!.producer.model ?? "unknown",
        selected: selected.selected,
        loaded: selected.loaded,
        observedUse: selected.observedUse,
        verification: record.checks
          .map<SkillObservation["verification"][number]>((row) => ({
            receiptId: row.receiptId,
            status: verificationStatus(row),
            sourceRevision: row.source.revision ?? "unknown",
          }))
          .slice(0, 40),
        corrections: source.corrections,
        usage: {
          inputTokens: record.usage?.inputTokens ?? null,
          outputTokens: record.usage?.outputTokens ?? null,
          costUsd: record.usage?.reportedCostUsd ?? null,
          elapsedMs: source.elapsedMs,
          coverage: usageCoverage(record),
        },
      };
    },
    ...(evaluator
      ? {
          compareVersions: evaluator,
          previewComparison: async (access, baseline, candidate, evaluationAgentId) =>
            ports.evaluation!.preview(
              await evaluationAccess(access),
              baseline,
              candidate,
              evaluationAgentId,
            ),
          assertPreviewCurrent: async (access, preview) =>
            ports.evaluation!.assertPreviewCurrent(await evaluationAccess(access), preview),
        }
      : {}),
    now: ports.now,
  });
  return {
    lessons,
    /** Present only when `botMemory` ports were supplied. */
    memoryChanges,
    effectiveness,
    async selectedEvidence(projectId: string, ref: LessonEvidence) {
      return currentEvidence(await project(projectId), ref);
    },
  };
}
