import { dispatchComposerAgentMessage, enqueueComposerAgentMessage } from "@/composer/actions";
import { createMessageSubmissionWriter } from "@/composer/submission/writer";
import { assertManagerSubmission } from "@/features/manager-suite/manager/readiness";
import type { SendBehavior } from "@/hooks/use-settings";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { selectAgentTurnPresentation, useSessionStore } from "@/stores/session-store";
import type { VoiceAgentRef } from "./targets";

/** Sends one spoken message the way the chat composer sends a typed one. */
export async function sendVoiceMessage(input: {
  target: VoiceAgentRef;
  text: string;
  messageId: string;
  sendBehavior: SendBehavior;
}): Promise<void> {
  const { serverId, agentId } = input.target;
  const client = getHostRuntimeStore().getClient(serverId);
  const session = useSessionStore.getState().sessions[serverId];
  if (!client?.isConnected || !session?.agents.has(agentId)) {
    throw new Error("VOICE_TARGET_UNAVAILABLE");
  }
  assertManagerSubmission(serverId, agentId, "agent");
  const turn = selectAgentTurnPresentation(session, agentId);
  const message = {
    client,
    agentId,
    text: input.text,
    messageId: input.messageId,
    attachments: [],
  };
  if (
    turn.isActive &&
    input.sendBehavior === "queue" &&
    session.serverInfo?.features?.agentMessageQueue === true
  ) {
    await enqueueComposerAgentMessage({ ...message, behaviorFromSettings: true });
    return;
  }
  const behavior = input.sendBehavior === "interrupt" ? "interrupt" : "steer";
  await dispatchComposerAgentMessage({
    ...message,
    behaviorFromSettings: true,
    submission: createMessageSubmissionWriter(serverId),
    ...(turn.isActive ? { activeTurnBehavior: behavior } : {}),
    ...(turn.isActive && behavior === "steer" && turn.turnId ? { activeTurnId: turn.turnId } : {}),
  });
}
