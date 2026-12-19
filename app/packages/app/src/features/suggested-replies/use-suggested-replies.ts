import { useCallback, useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/shallow";
import { generateMessageId } from "@/types/stream";
import { readSideAnswer } from "@/composer/side-question";
import { useSessionStore, selectAgentTimelineState } from "@/stores/session-store";
import { parseSuggestedReplies } from "./model";

interface SuggestedRepliesClient {
  sendAgentMessage(
    agentId: string,
    text: string,
    options?: { messageId?: string; images?: never[]; attachments?: never[] },
  ): Promise<unknown>;
}

export interface SettledAssistantReply {
  id: string;
  text: string;
}

export function selectSettledAssistantReply(
  state: ReturnType<typeof useSessionStore.getState>,
  serverId: string,
  agentId: string,
): SettledAssistantReply | null {
  const session = state.sessions[serverId];
  const agent = session?.agents.get(agentId) ?? session?.agentDetails.get(agentId);
  if (!session || !agent) return null;
  if (agent.status === "running" || agent.status === "initializing") return null;
  const timeline = selectAgentTimelineState(session, agentId);
  if (timeline.status === "cold") return null;
  for (let index = timeline.items.length - 1; index >= 0; index -= 1) {
    const item = timeline.items[index]!;
    if (item.kind === "user_message") return null;
    if (item.kind === "assistant_message") {
      const text = item.text?.trim();
      return text ? { id: item.id, text } : null;
    }
  }
  return null;
}

/**
 * Suggested replies to the last settled answer, asked once per answer from the host's
 * small out-of-band model call. Off when the setting is off, when the chat is running,
 * or when the host does not advertise suggestedReplies.
 */
export function useSuggestedReplies(input: {
  serverId: string;
  agentId: string;
  enabled: boolean;
  client: SuggestedRepliesClient | null;
}) {
  const { serverId, agentId, enabled, client } = input;
  const supported = useSessionStore(
    (state) =>
      (state.sessions[serverId]?.serverInfo?.features as { suggestedReplies?: boolean } | undefined)
        ?.suggestedReplies === true,
  );
  const reply = useSessionStore(
    useShallow((state) => selectSettledAssistantReply(state, serverId, agentId)),
  );
  const [answer, setAnswer] = useState<{ key: string; replies: string[] } | null>(null);
  const asked = useRef(new Set<string>());
  const key =
    reply && enabled && supported
      ? `${serverId}|${agentId}|${reply.id}|${reply.text.length}:${reply.text.slice(-80)}`
      : null;

  useEffect(() => {
    if (!key || !reply || !client || !enabled || !supported) return;
    if (asked.current.has(key)) return;
    asked.current.add(key);
    let live = true;
    void (async () => {
      try {
        const result = await client.sendAgentMessage(agentId, "/suggest-replies", {
          messageId: generateMessageId(),
          images: [],
          attachments: [],
        });
        const replies = parseSuggestedReplies(readSideAnswer(result));
        if (live && replies.length > 0) setAnswer({ key, replies });
      } catch {
        // No chips for this reply; the chat keeps working normally.
      }
    })();
    return () => {
      live = false;
    };
  }, [agentId, client, enabled, key, reply, supported]);

  useEffect(() => {
    if (!key && answer) setAnswer(null);
  }, [answer, key]);

  const dismiss = useCallback(() => setAnswer(null), []);
  return {
    replies: key && answer?.key === key ? answer.replies : [],
    dismiss,
  };
}
