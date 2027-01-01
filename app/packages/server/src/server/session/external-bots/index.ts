// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { ZodError } from "zod";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";
import type { ChannelManagementAdmission } from "../../../features/chat-agents/channel-agent/index.js";
import type { ExternalBotsError } from "@getpaseo/protocol/external-bots";
import { ExternalConnectorError } from "../../../features/agent-session/bots/external-connector/contracts.js";
import type { ExternalConnectorService } from "../../../features/agent-session/bots/external-connector/service.js";

function errorCode(error: unknown): ExternalBotsError {
  if (error instanceof ExternalConnectorError) return error.code;
  if (error instanceof ZodError) return "EXTERNAL_BOTS_INVALID";
  return "EXTERNAL_BOTS_UNAVAILABLE";
}

/** Owner-only external Bot connector management. SessionAuthorization admits before this. */
export function createExternalBotsSessionHandler(options: {
  service?: ExternalConnectorService;
  emit(message: SessionOutboundMessage): void;
  active(): boolean;
  captureManagement(): ChannelManagementAdmission;
  /** Putting the Connector on the internet also needs the network permission. */
  canManageTunnels(): boolean;
  /** Only this computer's own connection may turn a built-in tunnel on (ADR-0033). */
  isLocalConnection(): boolean;
}) {
  const current = (): ExternalConnectorService => {
    if (!options.service) throw new ExternalConnectorError("EXTERNAL_BOTS_UNAVAILABLE");
    return options.service;
  };
  const canPublish = () => options.isLocalConnection() && options.canManageTunnels();
  const emit = (message: SessionOutboundMessage, admission: ChannelManagementAdmission) => {
    if (!options.active()) return;
    try {
      admission.assertCurrent();
    } catch {
      return;
    }
    options.emit(message);
  };
  return (message: SessionInboundMessage): Promise<void> | undefined => {
    if (message.type !== "external-bots.request") return undefined;
    return (async () => {
      const admission = options.captureManagement();
      admission.assertCurrent();
      let result: unknown = null;
      let error: ExternalBotsError | null = null;
      try {
        const service = current();
        const request = message.request;
        switch (request.action) {
          case "status":
            result = {
              ...(await service.status()),
              ...(options.isLocalConnection() ? {} : { tunnelLocalOnly: true as const }),
            };
            break;
          case "configure":
            if (request.tunnelProviderId && !canPublish()) {
              error = "EXTERNAL_BOTS_DENIED";
              break;
            }
            result = await service.configure(
              {
                enabled: request.enabled,
                ...(request.publicBaseUrl !== undefined
                  ? { publicBaseUrl: request.publicBaseUrl }
                  : {}),
                ...(request.tunnelProviderId !== undefined
                  ? { tunnelProviderId: request.tunnelProviderId }
                  : {}),
              },
              { canManageTunnels: canPublish() },
            );
            break;
          case "list_bots":
            result = await service.listBots();
            break;
          case "create_bot":
            result = await service.createBot({
              name: request.name,
              vendor: request.vendor,
              ...(request.instructions !== undefined ? { instructions: request.instructions } : {}),
            });
            break;
          case "remove_bot":
            result = await service.removeBot(request.botId);
            break;
          case "rotate_tokens":
            result = await service.rotateTokens(request.botId);
            break;
          case "revoke_credentials":
            result = await service.revokeBotCredentials(request.botId);
            break;
          case "set_paused":
            result = await service.setPaused(request.botId, request.paused);
            break;
          case "set_wake":
            result = await service.setWake(request.botId, request.wake);
            break;
          case "set_next_check_in":
            result = await service.setNextCheckIn(request.botId, request.nextCheckInAt);
            break;
          case "assign_task":
            result = await service.assignTask({
              botId: request.botId,
              title: request.title,
              instructions: request.instructions,
            });
            break;
          case "list_tasks":
            result = await service.listTasks(request.botId);
            break;
          case "list_hosted_chats":
            result = await service.listHostedChats();
            break;
          case "read_hosted_chat":
            result = await service.readHostedChat(request.botId, request.chatId);
            break;
          case "send_hosted_message":
            result = await service.sendHostedMessage(request);
            break;
          case "list_questions":
            result = await service.listQuestions(request.botId);
            break;
          case "needs_you":
            result = await service.needsYou();
            break;
          case "answer_question":
            result = await service.answerQuestion(request.questionId, request.answer);
            break;
          case "cancel_question":
            result = await service.cancelQuestion(request.questionId);
            break;
        }
      } catch (caught) {
        error = errorCode(caught);
      }
      admission.assertCurrent();
      emit(
        {
          type: "external-bots.response",
          payload: {
            requestId: message.requestId,
            result: result ?? null,
            error,
          },
        },
        admission,
      );
    })();
  };
}
