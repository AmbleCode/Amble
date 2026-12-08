import {
  enqueueComposerAgentMessage,
  type EnqueueComposerAgentMessageInput,
} from "@/composer/actions";
import { composerSubmissionText } from "@/composer/provider-commands";
import { useSessionStore } from "@/stores/session-store";
import { generateMessageId } from "@/types/stream";
import { readDeviceName } from "./device-name";
import { queuedDetails, type EditPlace } from "./edit-place";
import { holdMessage, readHeld, type HeldTarget } from "./hold";
import { hostCanKeep } from "./policy";
import { rememberQueuedImages } from "./previews";

/**
 * Queues a message from the composer: on the host when it can keep it, otherwise on this device
 * until it can be handed over. Order is kept: while anything waits here, later messages do too.
 */
export async function queueFromComposer(
  input: Omit<EnqueueComposerAgentMessageInput, "client" | "messageId"> & {
    serverId: string;
    client: EnqueueComposerAgentMessageInput["client"] | null;
    isOnline: () => boolean;
    /** Set when this queues an edit of a waiting message. */
    edit?: EditPlace;
  },
): Promise<"host" | "device" | "nothing"> {
  const { serverId, client, isOnline, edit, ...message } = input;
  if (!composerSubmissionText(message.text) && message.attachments.length === 0) return "nothing";
  const target: HeldTarget = { serverId, agentId: message.agentId };
  const taskMode = message.taskMode ?? "agent";
  const id = generateMessageId();
  const hold = () => {
    holdMessage(target, {
      id,
      text: composerSubmissionText(message.text),
      attachments: message.attachments,
      taskMode,
      ...(message.orchestration ? { orchestration: message.orchestration } : {}),
      ...(edit ? { edit } : {}),
    });
    return "device" as const;
  };
  const features = useSessionStore.getState().sessions[serverId]?.serverInfo?.features;
  if (!client || !isOnline() || !hostCanKeep(features, taskMode) || readHeld(target).length > 0) {
    return hold();
  }
  rememberQueuedImages(id, message.attachments);
  try {
    await enqueueComposerAgentMessage({
      ...message,
      client,
      messageId: id,
      queuedMessage: queuedDetails(await readDeviceName(), edit),
    });
  } catch (error) {
    // The connection dropped under the send. The same id makes a later handover safe.
    if (!isOnline()) return hold();
    throw error;
  }
  return "host";
}
