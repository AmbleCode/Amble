import type {
  AgentEngineeringInput,
  AgentEngineeringResult,
} from "@getpaseo/protocol/agent-engineering";
import type {
  SkillEffectivenessInput,
  SkillEffectivenessResult,
} from "@getpaseo/protocol/skill-effectiveness";

interface EngineeringScope {
  projectId: string;
  workspaceId: string;
  agentId: string;
}
interface SkillVersion {
  id: string;
  version: string;
  digest: string;
}

function sameVersion(left: SkillVersion, right: SkillVersion): boolean {
  return left.id === right.id && left.version === right.version && left.digest === right.digest;
}

function sameVersions(
  left: { baseline: SkillVersion; candidate: SkillVersion },
  right: { baseline: SkillVersion; candidate: SkillVersion },
): boolean {
  return sameVersion(left.baseline, right.baseline) && sameVersion(left.candidate, right.candidate);
}

/** Compare against the parsed request retained before the transport await. */
export function skillReplyMatches(
  projectId: string,
  request: SkillEffectivenessInput,
  result: SkillEffectivenessResult,
): boolean {
  switch (request.action) {
    case "list":
      return (
        result.type === "outcomes" && result.outcomes.every((row) => row.projectId === projectId)
      );
    case "record":
      return (
        result.type === "recorded" &&
        result.outcome.projectId === projectId &&
        result.outcome.observation.runId === request.runId &&
        sameVersion(result.outcome.skill, request.skill)
      );
    case "previewComparison":
      return (
        result.type === "comparison-preview" &&
        result.source.agentId === request.evaluationAgentId &&
        sameVersions(result, request)
      );
    case "compare":
      return (
        result.type === "comparison" &&
        result.reviewedPreview.previewId === request.expectedPreviewId &&
        result.reviewedPreview.source.agentId === request.evaluationAgentId &&
        sameVersions(result, request)
      );
  }
}

function sameScope(left: EngineeringScope, right: EngineeringScope): boolean {
  return (
    left.projectId === right.projectId &&
    left.workspaceId === right.workspaceId &&
    left.agentId === right.agentId
  );
}

function sameRuntimeScope(
  scope: EngineeringScope & { computerId: string },
  expected: EngineeringScope,
  computerId: string | undefined,
): boolean {
  return sameScope(scope, expected) && scope.computerId === computerId;
}

/** Envelope scope/action is checked by the transport before this nested check. */
export function engineeringReplyMatches(
  expected: EngineeringScope,
  computerId: string | undefined,
  request: AgentEngineeringInput,
  result: AgentEngineeringResult,
): boolean {
  switch (result.action) {
    case "context.prepare":
      return sameScope(result.plan.scope, expected);
    case "context.use":
      return request.action === "context.use" && result.planId === request.planId;
    case "retrieval.start":
      return sameScope(result.report.scope, expected);
    case "retrieval.round":
    case "retrieval.finish":
      if (request.action !== "retrieval.round" && request.action !== "retrieval.finish")
        return false;
      return sameScope(result.report.scope, expected) && result.report.id === request.id;
    case "run.inspect":
      return !result.record || sameRuntimeScope(result.record.scope, expected, computerId);
    case "provider.inspect":
    case "provider.diagnose":
      return !result.report || sameRuntimeScope(result.report.scope, expected, computerId);
    case "progress.inspect":
      return !result.snapshot || sameRuntimeScope(result.snapshot.scope, expected, computerId);
    case "project.lessons":
    case "project.evidence":
      return true;
  }
}
