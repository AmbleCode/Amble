// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { UploadedImage } from "@getpaseo/protocol/agent-types";
import type { QueuedProviderSwitch } from "@getpaseo/protocol/messages";
import type { Logger } from "pino";
import { OWNER_CONNECTION_ACTOR } from "../../features/agent-session/agent-mode-guard/index.js";
import {
  AgentAlreadyOnProviderError,
  AgentProviderSwitchStartError,
  type AgentManager,
  type ManagedAgent,
} from "./agent-manager.js";
import {
  AgentTurnBusyError,
  AgentTurnStartRejectedError,
  sendPreparedPromptToAgent,
  startAgentRun,
  type PromptDispatchResult,
  type SendPromptToAgentParams,
} from "./agent-prompt.js";
import type { AgentPromptInput } from "./agent-sdk-types.js";

export interface ProviderSwitchTurn {
  routingEntryBlocked?: boolean | undefined;
  agentManager: AgentManager;
  logger: Logger;
  agentId: string;
  providerSwitch: QueuedProviderSwitch;
  prompt: AgentPromptInput;
  uploadedImages?: readonly UploadedImage[];
  messageId: string;
  /** Cut a running turn for the switch. Otherwise the switch is rejected while one runs. */
  interruptRunning?: boolean;
  /** Runs once the target provider is committed, before its first turn starts. */
  beforeDispatch?: () => Promise<void>;
  /** Claims the prompt when the target provider admits it. */
  admit?: () => boolean;
}

/**
 * Move a chat to another provider and start the first turn there with `prompt`. A failure after
 * the move is an `AgentProviderSwitchStartError`: the chat stays on the target.
 */
export async function startProviderSwitchTurn(
  turn: ProviderSwitchTurn,
): Promise<PromptDispatchResult & { agent: ManagedAgent }> {
  const { agentManager, agentId, providerSwitch, messageId } = turn;
  let dispatch: PromptDispatchResult | undefined;
  const switched = await agentManager.switchAgentProvider(agentId, {
    toProvider: providerSwitch.provider,
    model: providerSwitch.model,
    modeId: providerSwitch.modeId,
    thinkingOptionId: providerSwitch.thinkingOptionId,
    providerOptions: providerSwitch.providerOptions,
    prompt: turn.prompt,
    messageId,
    interruptRunning: turn.interruptRunning,
    admitFirstTurn: async (result, switchReservationToken) => {
      try {
        await turn.beforeDispatch?.();
        dispatch = await startAgentRun(agentManager, agentId, result.handoffPrompt, turn.logger, {
          idleOnly: true,
          skipPluginReload: true,
          switchReservationToken,
          admit: turn.admit,
          runOptions: {
            clientMessageId: messageId,
            routingEntryBlocked: turn.routingEntryBlocked,
            ...(turn.uploadedImages?.length ? { uploadedImages: turn.uploadedImages } : {}),
          },
        });
      } catch (error) {
        throw new AgentProviderSwitchStartError(
          agentManager.getAgent(agentId) ?? result.agent,
          error,
        );
      }
    },
  });
  if (!dispatch) throw new Error(`Provider switch for agent ${agentId} started no turn`);
  return { ...dispatch, agent: switched.agent };
}

type QueuedSwitchDispatch = Pick<
  SendPromptToAgentParams,
  | "agentManager"
  | "agentStorage"
  | "agentId"
  | "prompt"
  | "uploadedImages"
  | "activeTurnBehavior"
  | "clearPendingPermissions"
  | "unarchive"
  | "logger"
> & {
  providerSwitch: QueuedProviderSwitch;
  messageId: string;
  routingEntryBlocked?: boolean | undefined;
  /** Wait for the running turn to end. Otherwise the switch replaces it. */
  idleOnly: boolean;
  admit: () => boolean;
};

/**
 * Run a provider switch that waited in the message queue. A chat that already moved to the target
 * takes the prompt and the chosen settings. A switch that fails is a rejected turn start, so the
 * queue keeps the message and holds.
 */
export async function runQueuedProviderSwitch(
  queued: QueuedSwitchDispatch,
): Promise<PromptDispatchResult> {
  const { providerSwitch, messageId, ...send } = queued;
  try {
    return await startProviderSwitchTurn({
      agentManager: queued.agentManager,
      logger: queued.logger,
      agentId: queued.agentId,
      providerSwitch,
      prompt: queued.prompt,
      uploadedImages: queued.uploadedImages,
      messageId,
      interruptRunning: !queued.idleOnly,
      routingEntryBlocked: queued.routingEntryBlocked,
      admit: queued.admit,
    });
  } catch (error) {
    if (error instanceof AgentAlreadyOnProviderError) {
      return sendPreparedPromptToAgent({
        ...send,
        runOptions: { clientMessageId: messageId, routingEntryBlocked: queued.routingEntryBlocked },
        beforeDispatch: () => applySettings(queued.agentManager, queued.agentId, providerSwitch),
      });
    }
    if (error instanceof AgentTurnBusyError && queued.idleOnly) throw error;
    const cause = error instanceof AgentProviderSwitchStartError ? error.cause : error;
    throw new AgentTurnStartRejectedError(cause instanceof Error ? cause.message : String(cause), {
      cause,
    });
  }
}

async function applySettings(
  agentManager: AgentManager,
  agentId: string,
  { model, modeId, thinkingOptionId, providerOptions }: QueuedProviderSwitch,
): Promise<void> {
  // Modified by Amble: only an owner connection's send request queues a provider switch, so its
  // settings apply with the owner actor, as the direct switch path does.
  if (model) await agentManager.setAgentModel(agentId, model);
  if (modeId) await agentManager.setAgentMode(agentId, modeId, OWNER_CONNECTION_ACTOR);
  if (thinkingOptionId) await agentManager.setAgentThinkingOption(agentId, thinkingOptionId);
  if (providerOptions && Object.keys(providerOptions).length > 0)
    await agentManager.setAgentOptions(agentId, providerOptions, OWNER_CONNECTION_ACTOR);
}
