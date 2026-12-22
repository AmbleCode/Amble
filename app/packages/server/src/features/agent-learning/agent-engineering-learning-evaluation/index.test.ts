import { afterEach, expect, test, vi } from "vitest";
import { mkdir, mkdtemp, readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { HarnessExperimentService } from "../../providers/harness-experiments/index.js";
import { createSkillVersionEvaluator } from "../skill-effectiveness/index.js";
import {
  FIXED_WORKFLOW,
  UNCHANGED_WORKFLOW,
} from "../../providers/harness-experiments/evaluation/index.js";
import type { AgentClient, AgentSession } from "../../../server/agent/agent-sdk-types.js";
import type { LearningProjectAccess } from "../agent-engineering-learning/index.js";
import type { SkillVersion } from "../skill-effectiveness/index.js";
import {
  createAgentEngineeringLearningEvaluation,
  type LearningEvaluationTransport,
  type LearningEvaluationVersion,
} from "./index.js";
import { removeTempDir } from "../../../test-utils/temp-dir.js";
const baseline = { id: "skill", version: "1", digest: "a".repeat(64) },
  candidate = { id: "skill", version: "2", digest: "b".repeat(64) };
const temporary: string[] = [];
afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => removeTempDir(path)));
});
async function fixture() {
  const base = fileURLToPath(new URL("../../../../../../../output/v020-ecc/", import.meta.url));
  await mkdir(base, { recursive: true });
  const directory = await mkdtemp(join(base, "evaluation-fixture-"));
  temporary.push(directory);
  let stored: unknown = null,
    allowed = true,
    revision = "source-v1",
    profileAvailable = true;
  const access = {
    projectId: "project",
    root: "selected-root",
    current: () => true,
    authorize: async () => allowed,
  };
  const authority = () => {
    if (!allowed) throw new Error("SKILL_EFFECTIVENESS_DENIED");
  };
  const experiments = new HarnessExperimentService({
    read: async () => stored,
    write: async (next) => {
      stored = structuredClone(next);
    },
    getProject: async (id) => (id === access.projectId ? {} : null),
  });
  const close = vi.fn(async () => undefined);
  const run = vi.fn(async () => ({
    sessionId: "isolated-fixture",
    finalText: JSON.stringify({ text: "{}", toolCalls: [] }),
    timeline: [],
    usage: { inputTokens: 2, outputTokens: 1 },
  }));
  const session = {
    provider: "codex",
    id: "isolated-fixture",
    capabilities: {},
    run,
    subscribe: () => () => undefined,
    close,
    interrupt: vi.fn(async () => undefined),
    respondToPermission: vi.fn(async () => undefined),
  } as unknown as AgentSession;
  const createSession = vi.fn(async () => session);
  const client = { provider: "codex", capabilities: {}, createSession } as unknown as AgentClient;
  const resolveTransport = vi.fn(
    async (
      _access: LearningProjectAccess,
      agentId: string,
    ): Promise<LearningEvaluationTransport | null> =>
      agentId !== "selected-chat"
        ? null
        : {
            agentId,
            provider: "codex",
            model: "gpt-6.1-sol",
            revision,
            completion: {
              client,
              model: "gpt-6.1-sol",
              getCatalog: async () => [
                { provider: "codex", id: "gpt-6.1-sol", label: "Selected model" },
              ],
              getInferenceConfig: () => ({ isolation: "codex" as const, providerOptions: {} }),
              assertCurrent: authority,
            },
          },
  );
  const readVersion = vi.fn(
    async (
      _access: LearningProjectAccess,
      skill: SkillVersion,
    ): Promise<LearningEvaluationVersion> => ({
      skill,
      withdrawn: false,
      files: profileAvailable
        ? [
            {
              path: "amble-evaluation-profile.json",
              content: JSON.stringify(skill.version === "1" ? UNCHANGED_WORKFLOW : FIXED_WORKFLOW),
            },
          ]
        : [],
    }),
  );
  const evaluation = createAgentEngineeringLearningEvaluation({
    principalId: "owner",
    experiments,
    readVersion,
    resolveTransport,
    journalDirectory: directory,
  });
  return {
    evaluation,
    experiments,
    access,
    authority,
    directory,
    createSession,
    close,
    run,
    resolveTransport,
    readVersion,
    enable: () => experiments.set("owner", "project", true, authority),
    revoke: () => {
      allowed = false;
    },
    changeSource: () => {
      revision = "source-v2";
    },
    removeProfile: () => {
      profileAvailable = false;
    },
  };
}
test("preview requires explicit existing consent and exact safe profiles, never allocates native sessions", async () => {
  const f = await fixture();
  await expect(
    f.evaluation.preview(f.access, baseline, candidate, "selected-chat"),
  ).rejects.toThrow("SKILL_EFFECTIVENESS_COMPARISON_UNAVAILABLE");
  expect(f.readVersion).not.toHaveBeenCalled();
  await f.enable();
  const preview = await f.evaluation.preview(f.access, baseline, candidate, "selected-chat");
  expect(preview).toMatchObject({
    source: { agentId: "selected-chat", provider: "codex", model: "gpt-6.1-sol" },
    profiles: { baseline: UNCHANGED_WORKFLOW, candidate: FIXED_WORKFLOW },
    executionStarted: false,
    limits: { maxProposals: 0, maxRunMs: 300000, maxCostUsd: null },
  });
  expect(preview.profiles.baselineDigest).toBe(
    createHash("sha256").update(JSON.stringify(UNCHANGED_WORKFLOW)).digest("hex"),
  );
  expect(preview.profiles.candidateDigest).toBe(
    createHash("sha256").update(JSON.stringify(FIXED_WORKFLOW)).digest("hex"),
  );
  expect(f.createSession).not.toHaveBeenCalled();
  expect(await readdir(f.directory)).toEqual([]);
  f.removeProfile();
  await expect(f.evaluation.assertPreviewCurrent(f.access, preview)).rejects.toThrow(
    "SKILL_EFFECTIVENESS_COMPARISON_UNAVAILABLE",
  );
});
test("changed source, foreign conversation, stale preview and busy lease cannot begin comparison", async () => {
  const f = await fixture();
  await f.enable();
  const preview = await f.evaluation.preview(f.access, baseline, candidate, "selected-chat");
  await expect(f.evaluation.preview(f.access, baseline, candidate, "foreign-chat")).rejects.toThrow(
    "SKILL_EFFECTIVENESS_COMPARISON_UNAVAILABLE",
  );
  f.changeSource();
  await expect(
    f.evaluation.admit(f.access, baseline, candidate, {
      evaluationAgentId: "selected-chat",
      expectedPreviewId: preview.previewId,
    }),
  ).rejects.toThrow("SKILL_EFFECTIVENESS_COMPARISON_CHANGED");
  const selected = await f.evaluation.preview(f.access, baseline, candidate, "selected-chat");
  const lease = await f.experiments.bind("owner", "project", f.authority);
  await expect(
    f.evaluation.admit(f.access, baseline, candidate, {
      evaluationAgentId: "selected-chat",
      expectedPreviewId: selected.previewId,
    }),
  ).rejects.toThrow("SKILL_EFFECTIVENESS_COMPARISON_UNAVAILABLE");
  await lease?.finalize?.();
  expect(f.createSession).not.toHaveBeenCalled();
  expect(await readdir(f.directory)).toEqual([]);
});
test("production composition runs injected native transport through private held-out grading, durable admission and cleanup", async () => {
  const f = await fixture();
  await f.enable();
  const preview = await f.evaluation.preview(f.access, baseline, candidate, "selected-chat");
  const compare = createSkillVersionEvaluator({
    admit: (_access, b, c, selection) => f.evaluation.admit(f.access, b, c, selection),
    assertCurrent: (_access, admission) => f.evaluation.assertCurrent(f.access, admission),
  });
  const result = await compare(f.access, baseline, candidate, {
    evaluationAgentId: "selected-chat",
    expectedPreviewId: preview.previewId,
  });
  expect(result.report.status, result.report.diagnostic ?? "completed comparison").toBe(
    "completed",
  );
  expect(result.report.evaluationOpened).toBe(true);
  expect(
    result.report.cases.some((row) => row.phase === "evaluation" && row.condition === "fixed"),
  ).toBe(true);
  expect(result.report.claims).toMatchObject({
    automaticProductionPromotion: false,
    provenQualityGain: false,
  });
  expect(result.report.totals.costUsd).toBeNull();
  expect(f.createSession).toHaveBeenCalled();
  expect(f.createSession).toHaveBeenCalledWith(
    expect.objectContaining({
      internal: true,
      remoteInference: true,
      model: "gpt-6.1-sol",
      mcpServers: {},
      toolPolicy: { preapproved: [] },
    }),
    undefined,
    { persistSession: false },
  );
  expect(f.close).toHaveBeenCalledTimes(f.createSession.mock.calls.length);
  const journals = (await readdir(f.directory)).filter((name) => name.endsWith(".jsonl"));
  expect(journals).toHaveLength(1);
  const journal = await readFile(join(f.directory, journals[0]!), "utf8");
  expect(journal).toContain('"kind":"admission"');
  expect(journal).toContain('"kind":"settlement"');
  const next = await f.experiments.bind("owner", "project", f.authority);
  expect(next).toBeDefined();
  await next?.finalize?.();
});
test("opt-out revokes the original admitted lifetime and releases it without a provider call", async () => {
  const f = await fixture();
  await f.enable();
  const preview = await f.evaluation.preview(f.access, baseline, candidate, "selected-chat");
  const admission = await f.evaluation.admit(f.access, baseline, candidate, {
    evaluationAgentId: "selected-chat",
    expectedPreviewId: preview.previewId,
  });
  await f.experiments.set("owner", "project", false, f.authority);
  await expect(f.evaluation.assertCurrent(f.access, admission)).rejects.toThrow();
  await admission.finalize?.();
  expect(f.createSession).not.toHaveBeenCalled();
});

test("request cancellation reaches active native completion and releases the project lease", async () => {
  const f = await fixture();
  await f.enable();
  const controller = new AbortController();
  const access = { ...f.access, signal: controller.signal };
  const preview = await f.evaluation.preview(access, baseline, candidate, "selected-chat");
  let settle!: (result: Awaited<ReturnType<typeof f.run>>) => void;
  f.run.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        settle = resolve;
      }),
  );
  const compare = createSkillVersionEvaluator({
    admit: (_access, b, c, selection) => f.evaluation.admit(access, b, c, selection),
    assertCurrent: (_access, admission) => f.evaluation.assertCurrent(access, admission),
  });
  const pending = compare(access, baseline, candidate, {
    evaluationAgentId: "selected-chat",
    expectedPreviewId: preview.previewId,
  });
  const settled = pending.then(
    () => "unexpected-success",
    () => "canceled",
  );
  await vi.waitFor(() => expect(f.run).toHaveBeenCalledOnce());
  controller.abort();
  expect(await settled).toBe("canceled");
  expect(f.close).toHaveBeenCalledOnce();
  settle({
    sessionId: "isolated-fixture",
    finalText: JSON.stringify({ text: "late", toolCalls: [] }),
    timeline: [],
    usage: { inputTokens: 2, outputTokens: 1 },
  });
  await Promise.resolve();
  const next = await f.experiments.bind("owner", "project", f.authority);
  expect(next).toBeDefined();
  await next?.finalize?.();
});
