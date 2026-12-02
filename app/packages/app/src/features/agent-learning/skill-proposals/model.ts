import type {
  SkillProposalReviewWire,
  SkillProposalsOperation,
  SkillProposalsResult,
  SkillProposalSummaryWire,
} from "@getpaseo/protocol/skill-proposals";

/** The host call the model needs; the section binds it to the daemon client. */
export type SkillProposalsPort = (
  operation: SkillProposalsOperation,
) => Promise<SkillProposalsResult>;

export type SkillProposalsLoad =
  | { status: "loading" }
  | { status: "failed"; message: string }
  | { status: "loaded"; proposals: SkillProposalSummaryWire[] };

export type SkillProposalsOpen =
  | { status: "none" }
  | { status: "loading"; proposalId: string }
  | {
      status: "review";
      review: SkillProposalReviewWire;
      /** The owner has read the findings; sent as `acknowledgeScan` only when one is required. */
      acknowledged: boolean;
    };

export interface SkillProposalsState {
  load: SkillProposalsLoad;
  open: SkillProposalsOpen;
  busy: boolean;
  error: string | null;
  canApprove: boolean;
}

export interface SkillProposalsModel {
  getState(): SkillProposalsState;
  subscribe(listener: () => void): () => void;
  refresh(): Promise<void>;
  openReview(proposalId: string): Promise<void>;
  closeReview(): void;
  setAcknowledged(value: boolean): void;
  approve(): Promise<void>;
  reject(): Promise<void>;
  close(): void;
}

const FAILED =
  "Could not reach the skill review on this computer. Check the connection and try again.";

function canApprove(open: SkillProposalsOpen, busy: boolean): boolean {
  if (open.status !== "review" || busy || open.review.stale) return false;
  if (open.review.proposal.status !== "pending") return false;
  return !open.review.scan.requiresAcknowledgement || open.acknowledged;
}

/**
 * Owner review of agent-proposed skills (ADR-0198). Plain TypeScript, no React: the section
 * renders state and dispatches intent. Approval is bound to the digest the owner is looking at,
 * and the scan acknowledgement is sent only when the host said one is required.
 */
export function openSkillProposalsModel(port: SkillProposalsPort): SkillProposalsModel {
  let closed = false;
  let state: SkillProposalsState = {
    load: { status: "loading" },
    open: { status: "none" },
    busy: false,
    error: null,
    canApprove: false,
  };
  const listeners = new Set<() => void>();
  function publish(next: Omit<SkillProposalsState, "canApprove">) {
    if (closed) return;
    state = { ...next, canApprove: canApprove(next.open, next.busy) };
    for (const listener of listeners) listener();
  }
  const patch = (changes: Partial<Omit<SkillProposalsState, "canApprove">>) =>
    publish({ ...state, ...changes });

  async function refresh() {
    try {
      const result = await port({ action: "list" });
      if (result.action !== "list") throw new Error("SKILL_PROPOSALS_UNEXPECTED");
      patch({ load: { status: "loaded", proposals: result.proposals } });
    } catch {
      patch({ load: { status: "failed", message: FAILED } });
    }
  }

  async function decide(operation: "approve" | "reject") {
    const open = state.open;
    if (open.status !== "review" || state.busy) return;
    if (operation === "approve" && !state.canApprove) return;
    patch({ busy: true, error: null });
    try {
      const proposalId = open.review.proposal.proposalId;
      const result = await port(
        operation === "approve"
          ? {
              action: "approve",
              proposalId,
              reviewedDigest: open.review.digest,
              ...(open.review.scan.requiresAcknowledgement ? { acknowledgeScan: true } : {}),
            }
          : { action: "reject", proposalId },
      );
      if (result.action !== operation) throw new Error("SKILL_PROPOSALS_UNEXPECTED");
      patch({ busy: false, open: { status: "none" } });
      await refresh();
    } catch (error) {
      // The host's fixed code (for example SKILL_AUTHORING_STALE) is safe to show; nothing else is.
      const code =
        error instanceof Error ? /SKILL_AUTHORING_[A-Z_]+/u.exec(error.message)?.[0] : undefined;
      patch({
        busy: false,
        error: `${operation === "approve" ? "Could not approve" : "Could not reject"} this proposal.${code ? ` (${code})` : ""}`,
      });
    }
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh,
    async openReview(proposalId) {
      patch({ open: { status: "loading", proposalId }, error: null });
      try {
        const result = await port({ action: "review", proposalId });
        if (result.action !== "review") throw new Error("SKILL_PROPOSALS_UNEXPECTED");
        if (state.open.status === "loading" && state.open.proposalId === proposalId)
          patch({ open: { status: "review", review: result.review, acknowledged: false } });
      } catch {
        patch({ open: { status: "none" }, error: "Could not open this proposal." });
      }
    },
    closeReview: () => patch({ open: { status: "none" }, error: null }),
    setAcknowledged(value) {
      if (state.open.status === "review") patch({ open: { ...state.open, acknowledged: value } });
    },
    approve: () => decide("approve"),
    reject: () => decide("reject"),
    close() {
      closed = true;
      listeners.clear();
    },
  };
}
