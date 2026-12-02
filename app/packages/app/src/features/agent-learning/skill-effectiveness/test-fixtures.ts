import type { SkillComparisonPreview } from "@getpaseo/protocol/skill-effectiveness";
export const comparisonPreviewFixture: SkillComparisonPreview = {
  type: "comparison-preview",
  previewId: "f".repeat(64),
  baseline: { id: "skill", version: "1", digest: "a".repeat(64) },
  candidate: { id: "skill", version: "2", digest: "b".repeat(64) },
  profiles: {
    baseline: {
      version: 1,
      retrieval: "agent",
      evidence: "none",
      bytesPerSource: 1024,
      verification: "none",
    },
    candidate: {
      version: 1,
      retrieval: "search-first",
      evidence: "head-tail",
      bytesPerSource: 4096,
      verification: "citations",
    },
    baselineDigest: "c".repeat(64),
    candidateDigest: "d".repeat(64),
  },
  source: {
    agentId: "selected-chat",
    provider: "codex",
    model: "selected-model",
    thinkingOptionId: null,
    revision: "source-v1",
  },
  benchmark: { id: "safe-benchmark", revision: "benchmark-v1" },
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
