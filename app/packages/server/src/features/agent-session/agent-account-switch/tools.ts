import { z } from "zod";
import type pino from "pino";
import { AGENT_PROVIDER_CONTINUATION_DIAGNOSTIC_CODES } from "@getpaseo/protocol/errors";
import type {
  AgentManager,
  ProviderContinuationAssessment,
} from "../../../server/agent/agent-manager.js";
import { keySwitchErrorDiagnostic } from "../../../server/agent/key-switch-diagnostics.js";
import {
  PaseoToolInputError,
  type PaseoToolConfig,
  type PaseoToolExecutionContext,
  type PaseoToolResult,
} from "../../../server/agent/tools/types.js";

/**
 * Agent-callable form of the same-chat account Fork. Both tools sit on the host operation the
 * `agent.provider.continue.request` route already uses (`AgentManager.continueOnProvider`), so a
 * tool call and a person's click share the same history builder (the Fork context
 * bounded to 100,000 characters) and one result: the same agent id, timeline, workspace, labels,
 * and Goal authority, a fresh provider session, no inference and no new tab.
 */

export const ACCOUNT_SWITCH_GUIDANCE =
  "A target is any provider id from list_providers (a saved key, native account or other model service). Pick an eligible one, optionally a model id from list_models for that provider, and call switch_agent_account. The chat history is rebuilt into a fresh session on the target (same-chat Fork); it is sent to that provider, so only choose a provider the person would accept. Same-provider model changes stay with update_agent settings.model. Nothing here reads or returns credentials.";

export interface AccountSwitchProvider {
  provider: string;
  label?: string;
  description?: string;
  enabled: boolean;
  status: string;
}

type SwitchManager = Pick<
  AgentManager,
  | "assessProviderContinuation"
  | "continueOnProvider"
  | "hasInFlightRun"
  | "subscribe"
  | "appendTimelineItem"
>;

export interface AccountSwitchTarget {
  id: string;
  provider: string;
  config: { model?: string | null };
  runtimeInfo?: { model?: string | null } | null;
}

export interface AgentAccountSwitchOptions {
  registerTool(
    name: string,
    config: PaseoToolConfig,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- Matches registerTool; each handler types its own schema-validated input.
    handler: (input: any, context: PaseoToolExecutionContext) => Promise<PaseoToolResult>,
  ): void;
  manager: SwitchManager;
  callerAgentId?: string;
  /** Refuses a target the caller may not manage. */
  assertMayManage?: (agentId: string) => Promise<void>;
  useDestinationMode?: (agentId: string) => boolean;
  ensureLoaded(agentId: string): Promise<AccountSwitchTarget>;
  listProviders(): Promise<AccountSwitchProvider[]>;
  /** Recorded usage for a saved connection, if the host has any. Never fetches. */
  usageForProvider?(
    providerId: string,
  ): { usedPct: number | null; backAt: string | null } | undefined;
  logger: pino.Logger;
}

const SELF_SWITCH_POLL_MS = 25;
const SELF_SWITCH_MAX_WAIT_MS = 15_000;

/** One pending self-switch per agent per manager; a newer request replaces the older one. */
const pendingSelfSwitches = new WeakMap<object, Map<string, () => void>>();

function hostDiagnostic(error: unknown): string | null {
  const message = error instanceof Error ? error.message : "";
  return /^AGENT_PROVIDER_CONTINUATION_[A-Z_]+: /.test(message) ? message : null;
}

function refusal(error: unknown): PaseoToolInputError {
  const diagnostic = hostDiagnostic(error);
  if (diagnostic) return new PaseoToolInputError(diagnostic);
  // Provider text can echo configuration; only the redacted summary leaves the host.
  return new PaseoToolInputError(
    `${AGENT_PROVIDER_CONTINUATION_DIAGNOSTIC_CODES.PROVIDER_UNAVAILABLE}: ${
      keySwitchErrorDiagnostic(error).errorMessage
    }. The chat keeps its history; check list_agent_switch_targets and retry.`,
  );
}

function currentModelOf(agent: AccountSwitchTarget): string | null {
  return agent.runtimeInfo?.model ?? agent.config.model ?? null;
}

async function sleep(ms: number): Promise<void> {
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, ms);
    timer.unref?.();
  });
}

/**
 * A chat cannot replace its own session mid-reply. Accept the request, let the reply finish, then
 * move. Stop, a failed turn or removal drops the request; nothing retries or reschedules.
 */
function switchWhenReplyEnds(input: {
  manager: SwitchManager;
  agentId: string;
  provider: string;
  model?: string;
  useDestinationMode?: (() => boolean) | undefined;
  logger: pino.Logger;
}): void {
  const { manager, agentId, provider, model, logger, useDestinationMode } = input;
  const registry = pendingSelfSwitches.get(manager) ?? new Map<string, () => void>();
  pendingSelfSwitches.set(manager, registry);
  registry.get(agentId)?.();
  let unsubscribe: (() => void) | undefined;
  const cancel = () => {
    unsubscribe?.();
    if (registry.get(agentId) === cancel) registry.delete(agentId);
  };
  registry.set(agentId, cancel);
  const run = async () => {
    cancel();
    const deadline = Date.now() + SELF_SWITCH_MAX_WAIT_MS;
    while (manager.hasInFlightRun(agentId) && Date.now() < deadline)
      await sleep(SELF_SWITCH_POLL_MS);
    try {
      const target = { provider, ...(model ? { model } : {}) };
      if (useDestinationMode?.()) {
        await manager.continueOnProvider(agentId, target, { useDestinationMode });
      } else {
        await manager.continueOnProvider(agentId, target);
      }
    } catch (error) {
      const message = hostDiagnostic(error) ?? keySwitchErrorDiagnostic(error).errorMessage;
      logger.warn({ agentId, provider, err: message }, "agent.account_switch.deferred_failed");
      await manager
        .appendTimelineItem(agentId, {
          type: "notification",
          level: "warning",
          message: `The requested move to another account did not happen: ${message}`,
        })
        .catch(() => {});
    }
  };
  unsubscribe = manager.subscribe(
    (event) => {
      if (event.type === "agent_removed" && event.agentId === agentId) cancel();
      if (event.type !== "agent_stream" || event.agentId !== agentId) return;
      if (event.event.type === "turn_completed") void run();
      else if (event.event.type === "turn_canceled" || event.event.type === "turn_failed") cancel();
    },
    { agentId, replayState: false },
  );
}

const TargetEntrySchema = z.object({
  provider: z.string(),
  label: z.string(),
  description: z.string(),
  status: z.string(),
  current: z.boolean(),
  eligible: z.boolean(),
  code: z.string().optional(),
  reason: z.string().optional(),
  /** Share of the connection's reported limit already used; null when unreported. */
  usedPct: z.number().min(0).max(100).nullable(),
  /** When a limit the provider reported clears; null when it can run now. */
  backAt: z.string().nullable(),
});

/** Only the share and the back-at time leave the host; nothing else about the connection. */
function targetUsage(usage: { usedPct: number | null; backAt: string | null } | undefined): {
  usedPct: number | null;
  backAt: string | null;
} {
  return { usedPct: usage?.usedPct ?? null, backAt: usage?.backAt ?? null };
}

export function registerAgentAccountSwitchTools(options: AgentAccountSwitchOptions): void {
  const { manager, callerAgentId, logger } = options;

  function resolveTarget(agentId: string | undefined): string {
    const id = agentId?.trim() || callerAgentId;
    if (!id) throw new PaseoToolInputError("agentId is required outside an agent-scoped session");
    return id;
  }

  options.registerTool(
    "list_agent_switch_targets",
    {
      title: "List account switch targets",
      description: `List every connected key, account and provider an agent could be moved to with switch_agent_account, and for each whether it is eligible now (with the reason when it is not: busy, disabled, unavailable, already current, or no equally restrictive mode for a protected subagent). Omit agentId for yourself. Read-only: nothing is switched, sent or loaded into a provider. ${ACCOUNT_SWITCH_GUIDANCE}`,
      inputSchema: {
        agentId: z.string().optional().describe("Agent to inspect. Omit for yourself."),
      },
      outputSchema: {
        agentId: z.string(),
        currentProvider: z.string(),
        currentModel: z.string().nullable(),
        targets: z.array(TargetEntrySchema),
        guidance: z.string(),
      },
    },
    async ({ agentId: requested }: { agentId?: string }) => {
      const agentId = resolveTarget(requested);
      const agent = await options.ensureLoaded(agentId);
      const selfTurn = agentId === callerAgentId;
      const providers = await options.listProviders();
      const targets = await Promise.all(
        providers.map(async (entry) => {
          const current = entry.provider === agent.provider;
          const assessment: ProviderContinuationAssessment =
            !entry.enabled || entry.status !== "available"
              ? {
                  eligible: false,
                  code: AGENT_PROVIDER_CONTINUATION_DIAGNOSTIC_CODES.PROVIDER_UNAVAILABLE,
                  reason: `“${entry.label ?? entry.provider}” is ${
                    entry.enabled ? "not available" : "disabled"
                  } on this computer.`,
                }
              : await manager.assessProviderContinuation(agentId, entry.provider, {
                  waitForTurn: selfTurn,
                  ...(options.useDestinationMode?.(agentId)
                    ? { useDestinationMode: () => options.useDestinationMode?.(agentId) === true }
                    : {}),
                });
          const usage = targetUsage(options.usageForProvider?.(entry.provider));
          return {
            provider: entry.provider,
            label: entry.label ?? entry.provider,
            description: entry.description ?? "",
            status: entry.status,
            current,
            eligible: assessment.eligible,
            code: assessment.eligible ? undefined : assessment.code,
            reason: assessment.eligible ? undefined : assessment.reason,
            usedPct: usage.usedPct,
            backAt: usage.backAt,
          };
        }),
      );
      return {
        content: [],
        structuredContent: {
          agentId,
          currentProvider: agent.provider,
          currentModel: currentModelOf(agent),
          targets,
          guidance: ACCOUNT_SWITCH_GUIDANCE,
        },
      };
    },
  );

  options.registerTool(
    "switch_agent_account",
    {
      title: "Switch agent account",
      description: `Move an agent (another one, or yourself by omitting agentId) to a different connected key, account, provider or model through the same-chat account Fork. The agent keeps its id, timeline, workspace, labels, title and Goal; its history is rebuilt (bounded to 100,000 characters, tool activity summarized) into a fresh provider session on the target with no inference during the switch and no new tab. Moving yourself waits for your current reply to finish and then switches; end your turn normally. Refused, with a reason and no change, when the agent is busy with another agent's request, has a permission waiting, is already on that provider, the target is disabled or unavailable, or a protected subagent has no equally restrictive target mode. Other forks use the destination’s default mode. Use update_agent settings.model to change only the model on the current provider. Automatic key failover is a separate per-chat opt-in and is not changed. ${ACCOUNT_SWITCH_GUIDANCE}`,
      inputSchema: {
        agentId: z.string().optional().describe("Agent to move. Omit to move yourself."),
        provider: z
          .string()
          .trim()
          .min(1)
          .describe("Target provider id from list_agent_switch_targets or list_providers."),
        model: z
          .string()
          .trim()
          .min(1)
          .optional()
          .describe("Model id from list_models for that provider. Omit for its default."),
      },
      outputSchema: {
        success: z.boolean(),
        agentId: z.string(),
        provider: z.string(),
        model: z.string().nullable(),
        status: z.enum(["switched", "scheduled"]),
        message: z.string(),
      },
    },
    async ({
      agentId: requested,
      provider,
      model,
    }: {
      agentId?: string;
      provider: string;
      model?: string;
    }) => {
      const agentId = resolveTarget(requested);
      await options.assertMayManage?.(agentId);
      await options.ensureLoaded(agentId);
      const useDestinationMode = () => options.useDestinationMode?.(agentId) === true;
      try {
        if (agentId === callerAgentId && manager.hasInFlightRun(agentId)) {
          const assessment = await manager.assessProviderContinuation(agentId, provider, {
            waitForTurn: true,
            ...(useDestinationMode() ? { useDestinationMode } : {}),
          });
          if (!assessment.eligible)
            throw new PaseoToolInputError(`${assessment.code}: ${assessment.reason}`);
          switchWhenReplyEnds({ manager, agentId, provider, model, logger, useDestinationMode });
          return {
            content: [],
            structuredContent: {
              success: true,
              agentId,
              provider,
              model: model ?? null,
              status: "scheduled" as const,
              message:
                "Accepted. The move happens after your current reply ends; the chat continues on the new account from its saved history.",
            },
          };
        }
        const target = { provider, ...(model ? { model } : {}) };
        if (useDestinationMode()) {
          await manager.continueOnProvider(agentId, target, { useDestinationMode });
        } else {
          await manager.continueOnProvider(agentId, target);
        }
      } catch (error) {
        if (error instanceof PaseoToolInputError) throw error;
        throw refusal(error);
      }
      return {
        content: [],
        structuredContent: {
          success: true,
          agentId,
          provider,
          model: model ?? null,
          status: "switched" as const,
          message: "Switched. The chat history was carried over; no prompt was sent.",
        },
      };
    },
  );
}
