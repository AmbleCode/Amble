import type {
  SongChordsMemoryProposal,
  SongChordsMemoryRequest,
  SongChordsMemoryResult,
} from "@getpaseo/protocol/song-chords-memory";
import {
  AgentMemoryError,
  type MemoryProposal,
} from "../../../knowledge-and-memory/project-lessons/index.js";
import type { ChordsMemoryBotBinding, ChordsMemoryMount } from "./index.js";

export type ChordsMemoryReviewRequest = SongChordsMemoryRequest;
export type ChordsMemoryReviewRow = SongChordsMemoryProposal;

const row = (proposal: MemoryProposal): ChordsMemoryReviewRow => ({
  id: proposal.id,
  digest: proposal.digest,
  botId: proposal.agentId,
  action: proposal.change.action,
  title: proposal.change.entry.title,
  text: proposal.change.entry.text,
  memoryRevision: proposal.memoryRevision,
  scanSeverity: proposal.scan.severity,
  // A scan that did not run is not a clean scan.
  scanAvailable: !proposal.scan.findings.some((finding) => finding.kind === "scan-unavailable"),
  evidence: proposal.evidence.map((item) =>
    "kind" in item
      ? {
          kind: "manual-decision" as const,
          conversationId: null,
          messageId: null,
          decisionId: item.decisionId,
          revision: item.revision,
        }
      : {
          kind: "message" as const,
          conversationId: item.conversationId,
          messageId: item.messageId,
          decisionId: null,
          revision: item.revision,
        },
  ),
  createdAt: proposal.createdAt,
});

/**
 * Owner-session entry for Chords bot Memory proposals. `ownerAllowed` is the session's own owner
 * check (daemon.manage when wired to a message); no agent tool reaches this, so a proposal cannot
 * be approved by the bot that made it. Approval runs the existing project-lessons decide path,
 * which re-checks the displayed digest, consent, evidence and scan before the Memory owner writes,
 * and the Memory owner's `apply` re-checks the snapshot and entry revisions at write time.
 * An uncertain write is reported as `unknown` with `rereadRequired`; it is never replayed here.
 */
export function createChordsMemoryReviewRpc(deps: {
  mount: Pick<ChordsMemoryMount, "ownerAccess" | "proposals">;
  /** Host-bound project of a live Chords bot; null when unknown or archived. */
  resolveBot(botId: string): Promise<ChordsMemoryBotBinding | null>;
}) {
  return {
    async execute(
      access: { ownerAllowed(): boolean },
      request: ChordsMemoryReviewRequest,
    ): Promise<SongChordsMemoryResult> {
      try {
        if (!access.ownerAllowed()) throw new AgentMemoryError("DENIED");
        const bound = await deps.resolveBot(request.botId);
        if (!bound) throw new AgentMemoryError("DENIED");
        const owner = deps.mount.ownerAccess(bound, async () => access.ownerAllowed());
        const pending = async () => {
          const listed = await deps.mount.proposals.executeMemoryChange(owner, { action: "list" });
          return listed.filter(
            (item) => item.agentId === request.botId && item.decision === "pending",
          );
        };
        let outcome: SongChordsMemoryResult["outcome"] = null;
        let rereadRequired = false;
        if (request.action === "decide") {
          // Only the displayed pending proposal of this bot can be decided.
          const listed = await deps.mount.proposals.executeMemoryChange(owner, { action: "list" });
          const target = listed.find(
            (item) =>
              item.id === request.proposalId &&
              item.agentId === request.botId &&
              item.decision === "pending",
          );
          if (!target) throw new AgentMemoryError("REVIEW_CHANGED");
          try {
            await deps.mount.proposals.executeMemoryChange(owner, {
              action: "decide",
              id: request.proposalId,
              expectedDigest: request.expectedDigest,
              decision: request.decision,
            });
            outcome = request.decision === "approve" ? "applied" : "declined";
          } catch (error) {
            if (!(error instanceof AgentMemoryError) || error.code !== "APPLY_UNKNOWN") throw error;
            outcome = "unknown";
            rereadRequired = true;
          }
        }
        if (!access.ownerAllowed()) throw new AgentMemoryError("DENIED");
        let proposals: MemoryProposal[] = [];
        try {
          proposals = await pending();
        } catch (error) {
          // After an unknown write the list is best effort; the client must re-read anyway.
          if (!rereadRequired) throw error;
        }
        if (!access.ownerAllowed()) throw new AgentMemoryError("DENIED");
        return { proposals: proposals.map(row), outcome, rereadRequired };
      } catch (error) {
        if (error instanceof AgentMemoryError)
          throw new Error(`SONG_CHORDS_MEMORY_${error.code}`, { cause: error });
        throw error;
      }
    },
  };
}
