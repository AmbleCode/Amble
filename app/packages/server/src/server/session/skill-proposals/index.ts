import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";
import type {
  SkillProposalReviewWire,
  SkillProposalsResult,
} from "@getpaseo/protocol/skill-proposals";
import {
  SkillAuthoringError,
  scanIsClean,
  type SkillAuthoringService,
  type SkillOwner,
  type SkillProposalSummary,
} from "../../../features/agent-learning/skill-authoring/index.js";

/** The slice of the skill-authoring host the owner RPC needs. */
export type SkillProposalsSessionService = Pick<
  SkillAuthoringService,
  "listProposals" | "getReview" | "approve" | "reject" | "revise"
>;

type ProposalsMessage = Extract<SessionInboundMessage, { type: "agent.skills.proposals.request" }>;

const SAFE_CODES = new Set([
  "SKILL_AUTHORING_DENIED",
  "SKILL_AUTHORING_INVALID",
  "SKILL_AUTHORING_NONCONFORMANT",
  "SKILL_AUTHORING_NOT_FOUND",
  "SKILL_AUTHORING_EXISTS",
  "SKILL_AUTHORING_STALE",
  "SKILL_AUTHORING_REVIEW_CHANGED",
  "SKILL_AUTHORING_SCAN_ACK_REQUIRED",
  "SKILL_AUTHORING_NOT_PENDING",
  "SKILL_AUTHORING_UNAVAILABLE",
]);

const wireSummary = (summary: SkillProposalSummary) => ({
  proposalId: summary.proposalId,
  action: summary.action,
  skillName: summary.skillName,
  scope: summary.scope,
  projectId: summary.projectId,
  status: summary.status,
  origin: summary.origin,
  rationale: summary.rationale,
  createdAt: summary.createdAt,
  ...(summary.decidedAt === undefined ? {} : { decidedAt: summary.decidedAt }),
  scanStatus: summary.scanStatus,
  scanSeverity: summary.scanSeverity,
});

/**
 * Owner-only decisions on skill proposals (ADR-0198). Session admission (`daemon.manage`) has
 * already run; every operation also re-checks live owner authority through `SkillOwner.authorize`,
 * so a revoked or downgraded session cannot approve. An agent has no way to send this message.
 */
export function createSkillProposalsSessionHandler(options: {
  service?: SkillProposalsSessionService;
  /** Current owner authority for this connection; re-read on every operation. */
  allowed(): boolean;
  /** Stable owner identity for the decision record; never an agent id. */
  ownerId(): string;
  emit(message: SessionOutboundMessage): void;
  active(): boolean;
}) {
  const emit = (message: SessionOutboundMessage) => {
    if (options.active()) options.emit(message);
  };
  const owner = (): SkillOwner => ({
    kind: "owner",
    ownerId: options.ownerId(),
    authorize: async () => options.allowed(),
  });
  async function run(
    message: ProposalsMessage,
    service: SkillProposalsSessionService,
  ): Promise<SkillProposalsResult> {
    const operation = message.operation;
    if (!options.allowed()) throw new SkillAuthoringError("SKILL_AUTHORING_DENIED");
    switch (operation.action) {
      case "list":
        return {
          action: "list",
          proposals: (
            await service.listProposals({
              ...(operation.status ? { status: operation.status } : {}),
              ...(operation.projectId ? { projectId: operation.projectId } : {}),
            })
          )
            .slice(0, 300)
            .map(wireSummary),
        };
      case "list_suggestions":
        // COMPAT(botSuggestions): the older `list` stays as it was; only this adds `proposedBy`.
        return {
          action: "suggestions",
          proposals: (
            await service.listProposals({
              ...(operation.status ? { status: operation.status } : {}),
              ...(operation.projectId ? { projectId: operation.projectId } : {}),
              ...(operation.agentId ? { agentId: operation.agentId } : {}),
            })
          )
            .slice(0, 300)
            .map((summary) =>
              Object.assign(wireSummary(summary), {
                proposedBy: {
                  agentId: summary.proposedBy.agentId,
                  projectId: summary.proposedBy.projectId,
                },
              }),
            ),
        };
      case "revise": {
        const revised = await service.revise(owner(), operation.proposalId, {
          expectedDigest: operation.expectedDigest,
          content: operation.content,
        });
        return {
          action: "revised",
          proposalId: revised.proposalId,
          digest: revised.digest,
          scan: {
            status: revised.scan.status,
            severity: revised.scan.severity,
            requiresAcknowledgement: !scanIsClean(revised.scan),
            findings: revised.scan.findings
              .slice(0, 200)
              .map((finding) =>
                Object.assign(
                  { kind: finding.kind.slice(0, 80), message: finding.message.slice(0, 300) },
                  finding.path ? { path: finding.path.slice(0, 240) } : {},
                ),
              ),
          },
        };
      }
      case "review": {
        const review = await service.getReview(operation.proposalId);
        const proposal = review.proposal;
        const wire: SkillProposalReviewWire = {
          proposal: wireSummary({
            proposalId: proposal.proposalId,
            action: proposal.action,
            skillName: proposal.skillName,
            scope: proposal.scope,
            projectId: proposal.projectId,
            status: proposal.status,
            origin: proposal.origin,
            proposedBy: proposal.proposedBy,
            rationale: proposal.rationale,
            createdAt: proposal.createdAt,
            ...(proposal.decidedAt === undefined ? {} : { decidedAt: proposal.decidedAt }),
            scanSeverity: proposal.scan.severity,
            scanStatus: proposal.scan.status,
          }),
          digest: review.digest,
          stale: review.stale,
          currentRevision: review.currentRevision,
          diff: review.diff,
          references: proposal.references.map((reference) => ({
            path: reference.path,
            content: reference.content,
          })),
          scan: {
            status: proposal.scan.status,
            severity: proposal.scan.severity,
            requiresAcknowledgement: !scanIsClean(proposal.scan),
            findings: proposal.scan.findings
              .slice(0, 200)
              .map((finding) =>
                Object.assign(
                  { kind: finding.kind.slice(0, 80), message: finding.message.slice(0, 300) },
                  finding.path ? { path: finding.path.slice(0, 240) } : {},
                ),
              ),
          },
        };
        return { action: "review", review: wire };
      }
      case "approve": {
        const decided = await service.approve(owner(), operation.proposalId, {
          reviewedDigest: operation.reviewedDigest,
          ...(operation.acknowledgeScan === undefined
            ? {}
            : { acknowledgeScan: operation.acknowledgeScan }),
        });
        return { action: "approve", status: decided.status, revision: decided.revision };
      }
      case "reject": {
        const decided = await service.reject(owner(), operation.proposalId, operation.note);
        return { action: "reject", status: decided.status };
      }
    }
  }
  return (message: SessionInboundMessage): Promise<void> | undefined => {
    if (message.type !== "agent.skills.proposals.request") return undefined;
    return (async () => {
      try {
        if (!options.service) throw new SkillAuthoringError("SKILL_AUTHORING_UNAVAILABLE");
        const result = await run(message, options.service);
        // Authority is re-read after the work: a session revoked meanwhile gets nothing back.
        if (!options.allowed()) throw new SkillAuthoringError("SKILL_AUTHORING_DENIED");
        emit({
          type: "agent.skills.proposals.response",
          payload: { requestId: message.requestId, result },
        });
      } catch (error) {
        const code =
          error instanceof SkillAuthoringError && SAFE_CODES.has(error.code)
            ? error.code
            : "SKILL_AUTHORING_FAILED";
        emit({
          type: "rpc_error",
          payload: { requestId: message.requestId, requestType: message.type, code, error: code },
        });
      }
    })();
  };
}
