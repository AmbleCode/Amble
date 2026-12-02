import type {
  PeerAgentSummary,
  PeerRepoKey,
  PeerScope,
  PeerWorktreeMode,
} from "@getpaseo/protocol/peer-coordination";
import { peerRepoKeysMatch } from "./repo-key.js";
import type { PeerConnectionRecord } from "./consent-store.js";

export type PeerPresenceDeniedReason = "feature-disabled" | "no-connection";

export type PeerPresenceDecision =
  | { status: "denied"; reason: PeerPresenceDeniedReason }
  | {
      status: "granted";
      consentScope: PeerScope;
      match: boolean;
      branch?: string;
      worktreeMode?: PeerWorktreeMode;
      agentSummary?: PeerAgentSummary;
    };

/**
 * Decide one presence lookup. Fails closed: feature disabled or no connected
 * record denies before any local repo is inspected, so a requester cannot use the
 * accept/deny shape to probe which repos this host has. On grant, a non-matching
 * repo returns `match: false` with no branch/context, identical to a denial.
 */
export function evaluatePeerPresenceLookup(input: {
  featureEnabled: boolean;
  connection: PeerConnectionRecord | null;
  requestedRepoKey: PeerRepoKey;
  localRepoKeys: readonly PeerRepoKey[];
  branch?: string | null;
  worktreeMode?: PeerWorktreeMode;
  agentSummary?: PeerAgentSummary;
}): PeerPresenceDecision {
  if (!input.featureEnabled) {
    return { status: "denied", reason: "feature-disabled" };
  }
  if (!input.connection) {
    return { status: "denied", reason: "no-connection" };
  }

  const match = input.localRepoKeys.some((key) => peerRepoKeysMatch(key, input.requestedRepoKey));
  if (!match) {
    return { status: "granted", consentScope: input.connection.scope, match: false };
  }

  return {
    status: "granted",
    consentScope: input.connection.scope,
    match: true,
    ...(input.branch ? { branch: input.branch } : {}),
    ...(input.worktreeMode ? { worktreeMode: input.worktreeMode } : {}),
    ...(input.agentSummary ? { agentSummary: input.agentSummary } : {}),
  };
}
