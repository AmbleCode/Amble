import type { ProviderCapabilityEvidence, ProviderRuntimeIdentity } from "./contracts.js";
import type { RunEvidenceScope, RunEvidenceSource } from "../../verification/run-evidence/index.js";

/** Shared adapter-contract fixtures only. They make no installed support claim. */
export const providerConformanceFixtureRuntimes = [
  "claude",
  "codex",
  "copilot",
  "generic-acp",
] as const;
export function conformanceFixture(provider: string) {
  const scope: RunEvidenceScope = {
    computerId: "computer",
    projectId: "project",
    workspaceId: "workspace",
    agentId: "agent",
    runId: "run",
  };
  const source: RunEvidenceSource = { revision: "source", policyRevision: "policy" };
  const runtime: ProviderRuntimeIdentity = {
    provider,
    runtimeId: "fixture-adapter",
    version: "fixture-version",
    sessionId: "native-session",
    configurationRevision: "config-revision",
  };
  const evidence: ProviderCapabilityEvidence = {
    scope,
    source,
    runtime,
    capability: "tools",
    stage: "observed",
    status: "supported",
    referenceId: "native-tools-status-receipt",
    observedAt: "2026-10-24T12:00:00Z",
    origin: "runtime",
    diagnostic: null,
  };
  return { scope, source, runtime, evidence };
}
