import { OrchestrationModelRefSchema } from "@getpaseo/protocol/messages";
import { z } from "zod";

/**
 * Cross-host orchestration is the client-mediated half of model orchestration.
 * The host-owned `agents.orchestration` config still picks the orchestrator and
 * same-host sub-agents; this selection names the *other* connected computers the
 * orchestrator may delegate to and the sub-agent models they may use.
 *
 * It is a per-client preference, not host authority: a phone paired to a subset
 * of computers cannot offer the whole account's fleet, and the host still
 * authorizes every agent it runs. Keyed by the orchestrating host's `serverId`.
 */
export const CrossHostTargetSchema = z.strictObject({
  serverId: z.string().trim().min(1),
  models: z.array(OrchestrationModelRefSchema).default([]),
});

export type CrossHostTarget = z.infer<typeof CrossHostTargetSchema>;

/** Bounded so one client cannot queue unbounded delegations. */
export const MAX_CROSS_HOST_TARGETS = 8;
export const MAX_CROSS_HOST_MODELS = 4;
