import { randomUUID } from "node:crypto";
import type {
  AgentPermissionRequest,
  AgentPermissionResponse,
} from "../../../server/agent/agent-sdk-types.js";
import { analyzeApprovalReceipts, digest, eligibleCommand } from "./analyzer.js";
import {
  ApprovalSuggestionsError,
  type ApprovalOwnerAccess,
  type ApprovalProposal,
  type DecisionReceipt,
  type PermissionDecisionAuthority,
  type ReceiptStore,
} from "./contracts.js";
import { retainReceipts } from "./store.js";

export { analyzeApprovalReceipts } from "./analyzer.js";
export { createApprovalReceiptStore } from "./store.js";
export { ApprovalSuggestionsError } from "./contracts.js";
export type {
  ApprovalOwnerAccess,
  ApprovalProposal,
  PermissionDecisionAuthority,
} from "./contracts.js";

export interface PermissionDecisionObservation {
  projectId: string;
  sourceId: string;
  nativeSourceId?: string;
  independentSource: boolean;
  request: AgentPermissionRequest;
  response: AgentPermissionResponse;
  authority?: PermissionDecisionAuthority;
}

export function createApprovalSuggestions(ports: { store: ReceiptStore; now?: () => number }) {
  const now = ports.now ?? Date.now;
  return {
    async record(observation: PermissionDecisionObservation): Promise<void> {
      const { request, response, authority } = observation;
      const projectKey = digest(observation.projectId);
      const sourceKey = digest(observation.sourceId);
      let actor: DecisionReceipt["actor"] = authority?.kind ?? "unknown";
      if (authority?.kind === "owner" && !authority.current()) actor = "unknown";
      const receipt = {
        id: digest(JSON.stringify([projectKey, sourceKey, request.id])),
        projectKey,
        sourceKey,
        nativeSourceKey: digest(observation.nativeSourceId ?? observation.sourceId),
        at: now(),
        actor,
        independentSource: observation.independentSource,
        behavior: response.behavior,
        provider: request.provider === "claude" ? ("claude" as const) : ("other" as const),
        tool: request.name === "Bash" ? ("Bash" as const) : ("redacted" as const),
        // Edited inputs cannot be treated as approval of the originally requested command.
        command:
          response.behavior === "allow" && response.updatedInput ? null : eligibleCommand(request),
      };
      await ports.store.transact((receipts) => {
        // Revocation while queued excludes the evidence too.
        if (receipt.actor === "owner" && authority?.kind === "owner" && !authority.current())
          receipt.actor = "unknown";
        return {
          receipts: retainReceipts(
            receipts.some((entry) => entry.id === receipt.id) ? receipts : [...receipts, receipt],
            now(),
          ),
          result: undefined,
        };
      });
    },
    async list(access: ApprovalOwnerAccess): Promise<ApprovalProposal[]> {
      await assertOwner(access);
      const proposals = await ports.store.transact((receipts) => {
        const retained = retainReceipts(receipts, now());
        return {
          receipts: retained,
          result: analyzeApprovalReceipts(retained, digest(access.projectId), now()),
        };
      });
      await assertOwner(access);
      return proposals;
    },
  };
}
export type ApprovalSuggestions = ReturnType<typeof createApprovalSuggestions>;

export interface PendingApprovalTarget {
  projectId: string;
  request: AgentPermissionRequest;
  current(): boolean;
}
export interface ApprovalReviewPorts {
  suggestions: ApprovalSuggestions;
  access: ApprovalOwnerAccess;
  pending(agentId: string, requestId: string): Promise<PendingApprovalTarget | null>;
  /** Must use the existing permission response owner; never write rules directly. */
  respond(
    agentId: string,
    requestId: string,
    response: AgentPermissionResponse,
    assertCurrent: () => void,
  ): Promise<void>;
  now?: () => number;
}

/** Session-local owner hook. No agent-facing decision or rule-writing tool. */
export function createApprovalSuggestionReview(ports: ApprovalReviewPorts) {
  const now = ports.now ?? Date.now;
  const reviews = new Map<
    string,
    {
      proposal: ApprovalProposal;
      agentId: string;
      requestId: string;
      fingerprint: string;
      expiresAt: number;
    }
  >();
  let disposed = false;
  let preparing = 0;
  function check() {
    if (disposed || !ports.access.current())
      throw new ApprovalSuggestionsError("APPROVAL_SUGGESTIONS_DENIED");
  }
  async function pending(agentId: string, requestId: string, proposal: ApprovalProposal) {
    let target: PendingApprovalTarget | null;
    try {
      target = await ports.pending(agentId, requestId);
    } catch {
      throw new ApprovalSuggestionsError("APPROVAL_SUGGESTIONS_UNAVAILABLE");
    }
    check();
    if (
      !target ||
      target.projectId !== ports.access.projectId ||
      target.request.id !== requestId ||
      eligibleCommand(target.request) !== proposal.normalizedCommandPrefix
    )
      throw new ApprovalSuggestionsError("APPROVAL_SUGGESTIONS_STALE");
    const fingerprint = digest(JSON.stringify(target.request));
    return {
      fingerprint,
      current: () => target.current() && digest(JSON.stringify(target.request)) === fingerprint,
    };
  }
  return {
    async list() {
      check();
      const result = await ports.suggestions.list(ports.access);
      check();
      return result;
    },
    async review(input: { proposalId: string; agentId: string; requestId: string }) {
      const { proposalId, agentId, requestId } = input;
      check();
      for (const [id, review] of reviews) if (review.expiresAt <= now()) reviews.delete(id);
      if (reviews.size + preparing >= 32)
        throw new ApprovalSuggestionsError("APPROVAL_SUGGESTIONS_BUSY");
      preparing++;
      try {
        await assertOwner(ports.access);
        const proposal = (await ports.suggestions.list(ports.access)).find(
          (entry) => entry.id === proposalId,
        );
        if (!proposal) throw new ApprovalSuggestionsError("APPROVAL_SUGGESTIONS_STALE");
        const target = await pending(agentId, requestId, proposal);
        await assertOwner(ports.access);
        check();
        const reviewId = randomUUID();
        const expiresAt = Math.min(proposal.expiresAt, now() + 5 * 60 * 1000);
        if (!target.current() || expiresAt <= now())
          throw new ApprovalSuggestionsError("APPROVAL_SUGGESTIONS_STALE");
        reviews.set(reviewId, {
          proposal: { ...proposal },
          agentId,
          requestId,
          fingerprint: target.fingerprint,
          expiresAt,
        });
        return {
          reviewId,
          proposal: { ...proposal },
          agentId,
          requestId,
          expiresAt,
          destination: "projectSettings" as const,
        };
      } finally {
        preparing--;
      }
    },
    async decide(input: { reviewId: string; decision: "approve" | "reject" }) {
      const { reviewId, decision } = input;
      check();
      await assertOwner(ports.access);
      const review = reviews.get(reviewId);
      if (!review || review.expiresAt <= now() || !["approve", "reject"].includes(decision))
        throw new ApprovalSuggestionsError("APPROVAL_SUGGESTIONS_STALE");
      // One shot, including unknown provider outcomes. Never replay a lasting grant.
      reviews.delete(reviewId);
      if (decision === "reject") return { status: "rejected" as const };
      const proposals = await ports.suggestions.list(ports.access);
      if (!proposals.some((entry) => entry.id === review.proposal.id))
        throw new ApprovalSuggestionsError("APPROVAL_SUGGESTIONS_STALE");
      const target = await pending(review.agentId, review.requestId, review.proposal);
      if (target.fingerprint !== review.fingerprint)
        throw new ApprovalSuggestionsError("APPROVAL_SUGGESTIONS_STALE");
      await assertOwner(ports.access);
      check();
      try {
        await ports.respond(
          review.agentId,
          review.requestId,
          {
            behavior: "allow",
            updatedPermissions: [
              {
                type: "addRules",
                rules: [{ toolName: "Bash", ruleContent: review.proposal.normalizedCommandPrefix }],
                behavior: "allow",
                destination: "projectSettings",
              },
            ],
          },
          () => {
            check();
            if (
              !target.current() ||
              now() >= review.expiresAt ||
              now() >= review.proposal.expiresAt
            )
              throw new ApprovalSuggestionsError("APPROVAL_SUGGESTIONS_STALE");
          },
        );
      } catch (error) {
        if (error instanceof ApprovalSuggestionsError) throw error;
        throw new ApprovalSuggestionsError("APPROVAL_SUGGESTIONS_UNAVAILABLE");
      }
      await assertOwner(ports.access);
      check();
      return { status: "submitted" as const };
    },
    dispose() {
      disposed = true;
      reviews.clear();
    },
  };
}

async function assertOwner(access: ApprovalOwnerAccess): Promise<void> {
  try {
    if (access.current() && (await access.authorize()) && access.current()) return;
  } catch {
    /* Keep authorization failure details host-private. */
  }
  throw new ApprovalSuggestionsError("APPROVAL_SUGGESTIONS_DENIED");
}
