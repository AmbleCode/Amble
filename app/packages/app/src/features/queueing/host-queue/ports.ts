import type { AgentSnapshotPayload } from "@getpaseo/protocol/messages";
import { dispatchComposerAgentMessage, enqueueComposerAgentMessage } from "@/composer/actions";
import { resolveComposerAttachmentSubmitFormat } from "@/composer/attachments/submit";
import {
  beginStagedProviderSwitch,
  endStagedProviderSwitch,
  getFailedStartupSettings,
  captureStagedProviderSwitch,
  settleCommittedProviderSwitch,
  settleStagedProviderSwitch,
} from "@/composer/provider-switch";
import { createMessageSubmissionWriter } from "@/composer/submission/writer";
import { selectAgentTurnPresentation, useSessionStore } from "@/stores/session-store";
import type { HeldPorts } from "./deliver";
import { readDeviceName } from "./device-name";
import { queuedDetails } from "./edit-place";
import { removedElsewhere } from "./persist";
import { updateHeld, type HeldMessage, type HeldTarget } from "./hold";
import { hostCanKeep } from "./policy";
import { rememberQueuedImages } from "./previews";

interface HeldPortsOwner {
  isOnline: (serverId: string) => boolean;
  acceptAgent: (serverId: string, agent: AgentSnapshotPayload) => void | Promise<void>;
}

/** What a send needs to know about the chat at the moment it leaves this device. */
function readSend({ serverId, agentId }: HeldTarget) {
  const session = useSessionStore.getState().sessions[serverId];
  const client = session?.client;
  if (!client) throw new Error("The host is disconnected.");
  const features = session.serverInfo?.features;
  const agent = session.agents.get(agentId);
  const pending =
    features?.providerSwitching === true ? captureStagedProviderSwitch(serverId, agentId) : null;
  // The captured draft settles the switch; only its snapshot goes to the host.
  const captured = pending && pending.snapshot.provider !== agent?.provider ? pending : null;
  return {
    client,
    currentProvider: agent?.provider ?? null,
    currentModel: agent?.model ?? null,
    captured,
    stagedProviderSwitch: captured?.snapshot ?? null,
    attachmentSubmitFormat: resolveComposerAttachmentSubmitFormat({
      supportsForgeAttachments: features?.forgeSearch === true,
    }),
  };
}

function outgoing(target: HeldTarget, message: HeldMessage) {
  return {
    agentId: target.agentId,
    messageId: message.id,
    text: message.text,
    attachments: message.attachments,
    taskMode: message.taskMode,
    ...(message.orchestration ? { orchestration: message.orchestration } : {}),
  };
}

export function createHeldPorts(owner: HeldPortsOwner): HeldPorts {
  return {
    isReady({ serverId, agentId }) {
      const session = useSessionStore.getState().sessions[serverId];
      return (
        owner.isOnline(serverId) &&
        Boolean(session?.client) &&
        session?.agents.has(agentId) === true &&
        session.initializingAgents.get(agentId) !== true &&
        !getFailedStartupSettings(serverId, agentId)
      );
    },
    canQueueOnHost({ serverId }, message) {
      const features = useSessionStore.getState().sessions[serverId]?.serverInfo?.features;
      return hostCanKeep(features, message.taskMode);
    },
    isAgentBusy({ serverId, agentId }) {
      return selectAgentTurnPresentation(useSessionStore.getState().sessions[serverId], agentId)
        .isActive;
    },
    async queueOnHost(target, message) {
      // Another window may have handed it over or cancelled it. Returning drops it here too.
      if (await removedElsewhere(message.id)) return;
      const send = readSend(target);
      rememberQueuedImages(message.id, message.attachments);
      await enqueueComposerAgentMessage({
        ...send,
        ...outgoing(target, message),
        queuedMessage: queuedDetails(await readDeviceName(), message.edit),
        onProviderSwitchQueued: () => {
          if (send.captured) {
            settleStagedProviderSwitch(target.serverId, target.agentId, send.captured);
          }
        },
      });
    },
    async sendDirect(target, message) {
      if (await removedElsewhere(message.id)) return;
      const { serverId, agentId } = target;
      const send = readSend(target);
      const staged = send.captured;
      if (staged) beginStagedProviderSwitch(serverId, agentId);
      try {
        await dispatchComposerAgentMessage({
          ...send,
          ...outgoing(target, message),
          submission: createMessageSubmissionWriter(serverId),
          onProviderSwitchCommitted: async (agent) => {
            if (agent) await owner.acceptAgent(serverId, agent);
            if (!staged) return;
            const settled = await settleCommittedProviderSwitch({
              serverId,
              agentId,
              sentDraft: staged,
              committedProvider: agent?.provider ?? null,
              client: send.client,
            });
            // The failed settings stay for the person to retry or dismiss.
            if (!settled.applied) updateHeld(target, message.id, { error: settled.errorMessage });
          },
          // The agent may have started a turn of its own in this same moment. Steering joins
          // it instead of interrupting; with no turn running the host starts a normal one.
          activeTurnBehavior: "steer",
        });
      } finally {
        if (staged) endStagedProviderSwitch(serverId, agentId);
      }
    },
  };
}
