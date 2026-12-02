import { expect, test, vi } from "vitest";
import {
  SkillEffectivenessService,
  type SkillEffectivenessPorts,
  type SkillObservation,
} from "./index.js";
import type { SkillComparisonPreview } from "@getpaseo/protocol/skill-effectiveness";
const skill = { id: "publication", version: "1", digest: "a".repeat(64) };
const observation: SkillObservation = {
  runId: "run",
  runRevision: "r1",
  sourceRevision: "s1",
  taskCategory: "bug",
  provider: "provider",
  model: "model",
  selected: true,
  loaded: false,
  observedUse: false,
  verification: [],
  corrections: null,
  usage: {
    inputTokens: null,
    outputTokens: null,
    costUsd: null,
    elapsedMs: null,
    coverage: "unavailable",
  },
};
function fixture() {
  let state: unknown = null;
  let allowed = true;
  let withdrawn = false;
  let observed = observation;
  const ports: SkillEffectivenessPorts = {
    load: vi.fn(async () => state),
    save: vi.fn(async (_project, next) => {
      state = structuredClone(next);
    }),
    readPublication: vi.fn(async () => ({ ...skill, withdrawn })),
    capturePublicationCurrent: async (_access, _version, expected) => () =>
      allowed && withdrawn === expected,
    observeRun: vi.fn(async () => observed),
    now: () => 0,
  };
  return {
    service: new SkillEffectivenessService(ports),
    ports,
    access: { projectId: "project", authorize: async () => allowed },
    deny: () => {
      allowed = false;
    },
    withdraw: () => {
      withdrawn = true;
    },
    observe: (next: SkillObservation) => {
      observed = next;
    },
  };
}
test("records immutable version and distinguishes selection, loading and actual observed use", async () => {
  const f = fixture();
  const first = await f.service.execute(f.access, { action: "record", runId: "run", skill });
  expect(first.type === "recorded" && first.outcome.observation.observedUse).toBe(false);
  f.observe({
    ...observation,
    runRevision: "r2",
    loaded: true,
    observedUse: true,
    verification: [{ receiptId: "check", status: "failed", sourceRevision: "s1" }],
    corrections: 2,
    usage: { ...observation.usage, inputTokens: 100, coverage: "partial" },
  });
  await f.service.execute(f.access, { action: "record", runId: "run", skill });
  const result = await f.service.execute(f.access, { action: "list" });
  expect(result.type === "outcomes" && result.outcomes).toHaveLength(1);
  if (result.type === "outcomes") {
    expect(result.outcomes[0].skill).toEqual(skill);
    expect(result.outcomes[0].observation.verification[0].status).toBe("failed");
    expect(result.outcomes[0].observation.usage.costUsd).toBeNull();
  }
});
test("forged client outcome measurements and impossible use states are refused", async () => {
  const f = fixture();
  await expect(
    f.service.execute(f.access, { action: "record", runId: "run", skill, success: true }),
  ).rejects.toThrow("SKILL_EFFECTIVENESS_INVALID");
  f.observe({ ...observation, observedUse: true });
  await expect(
    f.service.execute(f.access, { action: "record", runId: "run", skill }),
  ).rejects.toThrow("SKILL_EFFECTIVENESS_EVIDENCE_UNAVAILABLE");
});
test("source changes make evidence stale, withdrawal blocks future use and denial hides metadata", async () => {
  const f = fixture();
  await f.service.execute(f.access, { action: "record", runId: "run", skill });
  f.observe({ ...observation, sourceRevision: "changed" });
  const result = await f.service.execute(f.access, { action: "list" });
  expect(result.type === "outcomes" && result.outcomes[0].freshness).toBe("stale");
  f.withdraw();
  await expect(
    f.service.execute(f.access, { action: "record", runId: "run", skill }),
  ).rejects.toThrow("SKILL_EFFECTIVENESS_PUBLICATION_WITHDRAWN");
  f.deny();
  await expect(f.service.execute(f.access, { action: "list" })).rejects.toThrow(
    "SKILL_EFFECTIVENESS_DENIED",
  );
});
test("comparison requires the existing bound evaluator, never raw success counts", async () => {
  const f = fixture();
  await expect(
    f.service.execute(f.access, {
      action: "previewComparison",
      baseline: skill,
      candidate: { ...skill, version: "2", digest: "b".repeat(64) },
      evaluationAgentId: "selected-chat",
    }),
  ).rejects.toThrow("SKILL_EFFECTIVENESS_COMPARISON_UNAVAILABLE");
  expect(f.ports.save).not.toHaveBeenCalled();
});
test("grant revocation while canonical observation is pending prevents persistence", async () => {
  const f = fixture();
  vi.mocked(f.ports.observeRun).mockImplementation(async () => {
    f.deny();
    return observation;
  });
  await expect(
    f.service.execute(f.access, { action: "record", runId: "run", skill }),
  ).rejects.toThrow("SKILL_EFFECTIVENESS_DENIED");
  expect(f.ports.save).not.toHaveBeenCalled();
});

test.each(["recorded", "outcomes"] as const)(
  "publication withdrawn during queued %s observation is denied before egress",
  async (type) => {
    const f = fixture();
    const recorded = await f.service.execute(f.access, { action: "record", runId: "run", skill });
    const result =
      type === "recorded" ? recorded : await f.service.execute(f.access, { action: "list" });
    let start!: () => void, finish!: (value: SkillObservation) => void;
    const entered = new Promise<void>((resolve) => {
      start = resolve;
    });
    vi.mocked(f.ports.observeRun).mockImplementationOnce(() => {
      start();
      return new Promise((resolve) => {
        finish = resolve;
      });
    });
    const pending = f.service.assertResponseCurrent(f.access, result);
    const denied = expect(pending).rejects.toThrow("SKILL_EFFECTIVENESS_PUBLICATION_UNAVAILABLE");
    await entered;
    f.withdraw();
    finish(observation);
    await denied;
  },
);

test("synchronous publication proof belongs to the exact validated result and retires on withdrawal", async () => {
  const f = fixture();
  const result = await f.service.execute(f.access, { action: "record", runId: "run", skill });
  await f.service.assertResponseCurrent(f.access, result);
  expect(f.service.responseCurrent(result)).toBe(true);
  expect(f.service.responseCurrent(structuredClone(result))).toBe(false);
  f.withdraw();
  expect(f.service.responseCurrent(result)).toBe(false);
});

test("a publication without a genuine current source proof cannot qualify a queued result", async () => {
  const f = fixture();
  const result = await f.service.execute(f.access, { action: "record", runId: "run", skill });
  f.ports.capturePublicationCurrent = async () => null;
  await expect(f.service.assertResponseCurrent(f.access, result)).rejects.toThrow(
    "SKILL_EFFECTIVENESS_PUBLICATION_UNAVAILABLE",
  );
  expect(f.service.responseCurrent(result)).toBe(false);
});

test.each(["record", "compare"] as const)(
  "missing publication proof rejects %s before persistence or evaluation admission",
  async (action) => {
    const f = fixture();
    f.ports.capturePublicationCurrent = async () => null;
    f.ports.previewComparison = vi.fn(async () => {
      throw new Error("unexpected preview");
    });
    f.ports.compareVersions = vi.fn(async () => {
      throw new Error("unexpected evaluation");
    });
    const input =
      action === "record"
        ? { action, skill, runId: "run" }
        : {
            action,
            baseline: skill,
            candidate: { ...skill, version: "2", digest: "b".repeat(64) },
            evaluationAgentId: "selected-chat",
            expectedPreviewId: "c".repeat(64),
          };
    await expect(f.service.execute(f.access, input)).rejects.toThrow(
      "SKILL_EFFECTIVENESS_PUBLICATION_UNAVAILABLE",
    );
    expect(f.ports.save).not.toHaveBeenCalled();
    expect(f.ports.previewComparison).not.toHaveBeenCalled();
    expect(f.ports.compareVersions).not.toHaveBeenCalled();
  },
);

test("empty history needs no publication proof; retained real records without one are explicitly unavailable", async () => {
  const f = fixture();
  await f.service.execute(f.access, { action: "record", runId: "run", skill });
  f.ports.capturePublicationCurrent = async () => null;
  await expect(f.service.execute(f.access, { action: "list" })).rejects.toThrow(
    "SKILL_EFFECTIVENESS_PUBLICATION_UNAVAILABLE",
  );
  vi.mocked(f.ports.load).mockResolvedValue(null);
  expect(await f.service.execute(f.access, { action: "list" })).toEqual({
    type: "outcomes",
    outcomes: [],
  });
});

test("comparison preview is read-only, exact-source-bound and revalidated before execution and outgoing delivery", async () => {
  const f = fixture(),
    candidate = { ...skill, version: "2", digest: "b".repeat(64) };
  const profile = {
    version: 1 as const,
    retrieval: "agent" as const,
    evidence: "none" as const,
    bytesPerSource: 1024 as const,
    verification: "none" as const,
  };
  const preview: SkillComparisonPreview = {
    type: "comparison-preview",
    previewId: "c".repeat(64),
    baseline: skill,
    candidate,
    profiles: {
      baseline: profile,
      candidate: profile,
      baselineDigest: "d".repeat(64),
      candidateDigest: "e".repeat(64),
    },
    source: {
      agentId: "chat",
      provider: "provider",
      model: "model",
      thinkingOptionId: null,
      revision: "source",
    },
    benchmark: { id: "safe", revision: "1" },
    limits: {
      maxTotalModelCalls: 1500,
      maxModelCallsPerTask: 6,
      maxProposals: 0,
      maxTaskMs: 30000,
      maxRunMs: 300000,
      maxCostUsd: null,
    },
    experimentConsent: true,
    staticPreview: true,
    executionStarted: false,
  };
  vi.mocked(f.ports.readPublication).mockImplementation(async (_access, version) => ({
    ...version,
    withdrawn: false,
  }));
  f.ports.previewComparison = vi.fn(async () => preview);
  let current = true;
  f.ports.assertPreviewCurrent = async () => {
    if (!current) throw new Error("SKILL_EFFECTIVENESS_COMPARISON_CHANGED");
  };
  f.ports.compareVersions = vi.fn(async () => {
    throw new Error("unexpected evaluation");
  });
  const result = await f.service.execute(f.access, {
    action: "previewComparison",
    baseline: skill,
    candidate,
    evaluationAgentId: "chat",
  });
  expect(result.type).toBe("comparison-preview");
  expect(f.ports.save).not.toHaveBeenCalled();
  expect(f.ports.compareVersions).not.toHaveBeenCalled();
  await f.service.assertResponseCurrent(f.access, result);
  await expect(
    f.service.execute(f.access, {
      action: "compare",
      baseline: skill,
      candidate,
      evaluationAgentId: "chat",
      expectedPreviewId: "f".repeat(64),
    }),
  ).rejects.toThrow("SKILL_EFFECTIVENESS_COMPARISON_CHANGED");
  expect(f.ports.compareVersions).not.toHaveBeenCalled();
  current = false;
  await expect(f.service.assertResponseCurrent(f.access, result)).rejects.toThrow(
    "SKILL_EFFECTIVENESS_COMPARISON_CHANGED",
  );
});

test("authorized sidecar history remains unavailable when runtime is gone, while denied source reads disclose nothing", async () => {
  const f = fixture();
  await f.service.execute(f.access, { action: "record", runId: "run", skill });
  vi.mocked(f.ports.observeRun).mockResolvedValue(null);
  const result = await f.service.execute(f.access, { action: "list" });
  expect(result.type === "outcomes" && result.outcomes[0].freshness).toBe("unavailable");
  if (result.type === "outcomes") expect(result.outcomes[0].observation.usage.costUsd).toBeNull();
  await f.service.assertResponseCurrent(f.access, result);
  vi.mocked(f.ports.observeRun).mockRejectedValue(new Error("SKILL_EFFECTIVENESS_DENIED"));
  const denied = await f.service.execute(f.access, { action: "list" });
  expect(denied.type === "outcomes" && denied.outcomes).toEqual([]);
  await expect(f.service.assertResponseCurrent(f.access, result)).rejects.toThrow(
    "SKILL_EFFECTIVENESS_DENIED",
  );
});
