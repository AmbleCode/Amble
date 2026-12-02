import { createHash, randomUUID } from "node:crypto";
import { join } from "node:path";
import {
  SkillComparisonPreviewSchema,
  SkillEvaluationProfileSchema,
  type SkillComparisonPreview,
} from "@getpaseo/protocol/skill-effectiveness";
import type { HarnessExperimentService } from "../../providers/harness-experiments/index.js";
import {
  createConfiguredEvaluationCompletion,
  createManagedEvaluationAdapter,
  createRepositoryBenchmark,
  createEvaluationJournal,
  type ConfiguredEvaluationCompletionOptions,
} from "../../providers/harness-experiments/evaluation/index.js";
import type { LearningProjectAccess } from "../agent-engineering-learning/index.js";
import type {
  SkillVersion,
  SkillEvaluationAdmission,
  SkillComparisonSelection,
} from "../skill-effectiveness/index.js";

export interface LearningEvaluationVersion {
  skill: SkillVersion;
  files: { path: string; content: string }[];
  withdrawn: boolean;
}
export interface LearningEvaluationTransport {
  agentId: string;
  provider: string;
  model: string;
  thinkingOptionId?: string;
  revision: string;
  /** Existing configured client/model, with its original synchronous source and grant fence. */
  completion: ConfiguredEvaluationCompletionOptions;
}
export interface AgentEngineeringLearningEvaluationPorts {
  principalId: string;
  experiments: Pick<HarnessExperimentService, "getSelection" | "bind">;
  readVersion(
    access: LearningProjectAccess,
    skill: SkillVersion,
  ): Promise<LearningEvaluationVersion | null>;
  /** Read-only lookup of the explicitly selected canonical project conversation. Never pick a default. */
  resolveTransport(
    access: LearningProjectAccess,
    evaluationAgentId: string,
  ): Promise<LearningEvaluationTransport | null>;
  /** Existing host-private evaluation evidence directory, prepared by its owner. */
  journalDirectory: string;
  prepareJournalDirectory?(access: LearningProjectAccess): Promise<void>;
  signal?: AbortSignal;
}
const hash = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
function fail(code: string): never {
  throw new Error(`SKILL_EFFECTIVENESS_${code}`);
}
const LIMITS = Object.freeze({
  maxTotalModelCalls: 1500,
  maxModelCallsPerTask: 6,
  maxProposals: 0 as const,
  maxTaskMs: 30_000,
  maxRunMs: 300_000,
  maxCostUsd: null,
});

/** Existing consent, safe fixture runner, configured native completion and durable journal composition. */
export function createAgentEngineeringLearningEvaluation(
  ports: AgentEngineeringLearningEvaluationPorts,
) {
  const benchmark = createRepositoryBenchmark();
  const owned = new WeakMap<
    SkillEvaluationAdmission,
    {
      access: LearningProjectAccess;
      preview: SkillComparisonPreview;
      lease: NonNullable<Awaited<ReturnType<HarnessExperimentService["bind"]>>>;
      source: LearningEvaluationTransport;
    }
  >();
  const authority = async (access: LearningProjectAccess) => {
    ports.signal?.throwIfAborted();
    access.signal?.throwIfAborted();
    if (!access.current() || !(await access.authorize()) || !access.current()) fail("DENIED");
  };
  const profile = async (access: LearningProjectAccess, skill: SkillVersion) => {
    const version = await ports.readVersion(access, skill);
    await authority(access);
    if (!version || !same(version.skill, skill) || version.withdrawn || version.files.length > 64)
      fail("COMPARISON_UNAVAILABLE");
    const files = version.files.filter((row) => row.path === "amble-evaluation-profile.json");
    if (files.length !== 1 || Buffer.byteLength(files[0]!.content) > 2048)
      fail("COMPARISON_UNAVAILABLE");
    let raw: unknown;
    try {
      raw = JSON.parse(files[0]!.content);
    } catch {
      fail("COMPARISON_UNAVAILABLE");
    }
    const parsed = SkillEvaluationProfileSchema.safeParse(raw);
    if (!parsed.success) fail("COMPARISON_UNAVAILABLE");
    return {
      profile: parsed.data,
      digest: createHash("sha256").update(files[0]!.content).digest("hex"),
    };
  };
  const inspect = async (
    access: LearningProjectAccess,
    baseline: SkillVersion,
    candidate: SkillVersion,
    evaluationAgentId: string,
  ) => {
    await authority(access);
    if (same(baseline, candidate)) fail("INVALID");
    const consent = await ports.experiments.getSelection(ports.principalId, access.projectId, () =>
      authority(access),
    );
    if (!consent.enabled || consent.projectOccupied) fail("COMPARISON_UNAVAILABLE");
    const b = await profile(access, baseline),
      c = await profile(access, candidate);
    const source = await ports.resolveTransport(access, evaluationAgentId);
    await authority(access);
    if (
      !source ||
      source.agentId !== evaluationAgentId ||
      source.completion.client.provider !== source.provider ||
      source.completion.model !== source.model ||
      source.completion.thinkingOptionId !== source.thinkingOptionId
    )
      fail("COMPARISON_UNAVAILABLE");
    source.completion.assertCurrent();
    const body = {
      type: "comparison-preview" as const,
      baseline,
      candidate,
      profiles: {
        baseline: b.profile,
        candidate: c.profile,
        baselineDigest: b.digest,
        candidateDigest: c.digest,
      },
      source: {
        agentId: source.agentId,
        provider: source.provider,
        model: source.model,
        thinkingOptionId: source.thinkingOptionId ?? null,
        revision: source.revision,
      },
      benchmark: { id: benchmark.id, revision: benchmark.revision },
      limits: LIMITS,
      experimentConsent: true as const,
      staticPreview: true as const,
      executionStarted: false as const,
    };
    const preview = SkillComparisonPreviewSchema.parse({
      ...body,
      previewId: hash([ports.principalId, access.projectId, body]),
    });
    await authority(access);
    source.completion.assertCurrent();
    return { preview, source };
  };
  const preview = async (
    access: LearningProjectAccess,
    baseline: SkillVersion,
    candidate: SkillVersion,
    evaluationAgentId: string,
  ) => (await inspect(access, baseline, candidate, evaluationAgentId)).preview;
  const assertPreviewCurrent = async (
    access: LearningProjectAccess,
    selected: SkillComparisonPreview,
  ) => {
    const actual = await preview(
      access,
      selected.baseline,
      selected.candidate,
      selected.source.agentId,
    );
    if (!same(actual, selected)) fail("COMPARISON_CHANGED");
  };
  return {
    preview,
    assertPreviewCurrent,
    async admit(
      access: LearningProjectAccess,
      baseline: SkillVersion,
      candidate: SkillVersion,
      selection?: SkillComparisonSelection,
    ): Promise<SkillEvaluationAdmission> {
      await authority(access);
      if (!selection) fail("COMPARISON_UNAVAILABLE");
      const selected = await inspect(access, baseline, candidate, selection.evaluationAgentId);
      if (selected.preview.previewId !== selection.expectedPreviewId) fail("COMPARISON_CHANGED");
      const requestLifetime = AbortSignal.any([
        ...(ports.signal ? [ports.signal] : []),
        ...(access.signal ? [access.signal] : []),
      ]);
      const lease = await ports.experiments.bind(
        ports.principalId,
        access.projectId,
        () => authority(access),
        requestLifetime,
      );
      if (!lease) fail("COMPARISON_UNAVAILABLE");
      let journal: ReturnType<typeof createEvaluationJournal> | undefined;
      try {
        await lease.assertCurrent();
        await assertPreviewCurrent(access, selected.preview);
        const completion = createConfiguredEvaluationCompletion(selected.source.completion);
        const adapter = createManagedEvaluationAdapter({
          identity: {
            provider: selected.source.provider,
            model: selected.source.model,
            measurement: "live",
            pricing: "unknown",
          },
          complete: completion,
          thinkingOptionId: selected.source.thinkingOptionId,
          assertCurrent: () => {
            lease.signal.throwIfAborted();
            selected.source.completion.assertCurrent();
          },
        });
        const admission: SkillEvaluationAdmission = {
          baseline: { skill: baseline, profile: selected.preview.profiles.baseline },
          candidate: { skill: candidate, profile: selected.preview.profiles.candidate },
          environmentRevision: selected.preview.previewId,
          adapter,
          options: {
            benchmark,
            limits: LIMITS,
            repeats: 1,
            signal: lease.signal,
            onAdmission: (row) => {
              if (!journal) fail("COMPARISON_UNAVAILABLE");
              journal.recordAdmission(row);
            },
            onCall: (row) => {
              if (!journal) fail("COMPARISON_UNAVAILABLE");
              journal.recordSettlement(row);
            },
            onCheckpoint: (row) => {
              if (!journal) fail("COMPARISON_UNAVAILABLE");
              journal.checkpoint(row);
            },
          },
          start: async (freezeId) => {
            await lease.assertCurrent();
            await assertPreviewCurrent(access, selected.preview);
            if (journal) fail("COMPARISON_CHANGED");
            await ports.prepareJournalDirectory?.(access);
            await lease.assertCurrent();
            await authority(access);
            selected.source.completion.assertCurrent();
            await assertPreviewCurrent(access, selected.preview);
            journal = createEvaluationJournal(
              join(ports.journalDirectory, `skill-${randomUUID()}.jsonl`),
              freezeId,
            );
          },
          finalize: async () => {
            try {
              journal?.close();
            } finally {
              await lease.finalize?.();
            }
          },
        };
        owned.set(admission, { access, preview: selected.preview, lease, source: selected.source });
        return admission;
      } catch (error) {
        try {
          journal?.close();
        } finally {
          await lease.finalize?.();
        }
        throw error;
      }
    },
    async assertCurrent(access: LearningProjectAccess, admission: SkillEvaluationAdmission) {
      const state = owned.get(admission);
      if (
        !state ||
        state.access.projectId !== access.projectId ||
        state.access.root !== access.root
      )
        fail("DENIED");
      await authority(state.access);
      await authority(access);
      await state.lease.assertCurrent();
      state.source.completion.assertCurrent();
      await assertPreviewCurrent(access, state.preview);
      state.source.completion.assertCurrent();
    },
  };
}
