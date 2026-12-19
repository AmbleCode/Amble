import { useCallback, useEffect, useRef, useState } from "react";
import { useShallow } from "zustand/shallow";
import { generateMessageId } from "@/types/stream";
import { readSideAnswer } from "@/composer/side-question";
import { useSessionStore } from "@/stores/session-store";
import { selectSettledAssistantReply } from "@/features/suggested-replies/use-suggested-replies";
import {
  PROMPT_SUGGESTION_BACKOFF_EVERY,
  PROMPT_SUGGESTION_MISS_THRESHOLD,
  parsePromptSuggestion,
} from "./model";

interface PromptSuggestionClient {
  sendAgentMessage(
    agentId: string,
    text: string,
    options?: { messageId?: string; images?: never[]; attachments?: never[] },
  ): Promise<unknown>;
}

/**
 * Asks the host for one next-prompt suggestion after a settled assistant answer, through the same
 * out-of-band side-answer path as suggested replies. Offerings the person did not use count as
 * misses; after 20 misses only every tenth eligible turn asks again.
 */
export function usePromptSuggestion(input: {
  serverId: string;
  agentId: string;
  enabled: boolean;
  blocked: boolean;
  client: PromptSuggestionClient | null;
}) {
  const { serverId, agentId, enabled, blocked, client } = input;
  const supported = useSessionStore(
    (state) =>
      (
        state.sessions[serverId]?.serverInfo?.features as
          | { promptSuggestions?: boolean }
          | undefined
      )?.promptSuggestions === true,
  );
  const reply = useSessionStore(
    useShallow((state) => selectSettledAssistantReply(state, serverId, agentId)),
  );
  const [answer, setAnswer] = useState<{ key: string; text: string } | null>(null);
  const asked = useRef(new Set<string>());
  const lastOfferedKey = useRef<string | null>(null);
  const usedCurrent = useRef(false);
  const misses = useRef(0);
  const eligibleTurns = useRef(0);

  const key =
    reply && enabled && supported
      ? `${serverId}|${agentId}|${reply.id}|${reply.text.length}:${reply.text.slice(-80)}`
      : null;

  useEffect(() => {
    if (!key) return;
    if (lastOfferedKey.current !== null && lastOfferedKey.current !== key && !usedCurrent.current) {
      misses.current += 1;
    }
    usedCurrent.current = false;
    lastOfferedKey.current = key;
  }, [key]);

  useEffect(() => {
    if (!key || !reply || !client || !enabled || !supported || blocked) return;
    if (asked.current.has(key)) return;
    asked.current.add(key);
    eligibleTurns.current += 1;
    if (
      misses.current >= PROMPT_SUGGESTION_MISS_THRESHOLD &&
      eligibleTurns.current % PROMPT_SUGGESTION_BACKOFF_EVERY !== 0
    ) {
      return;
    }
    let live = true;
    void (async () => {
      try {
        const result = await client.sendAgentMessage(agentId, "/suggest-prompt", {
          messageId: generateMessageId(),
          images: [],
          attachments: [],
        });
        const text = parsePromptSuggestion(readSideAnswer(result));
        if (live && text.length > 0) setAnswer({ key, text });
      } catch {
        // No ghost suggestion for this answer; the composer keeps working normally.
      }
    })();
    return () => {
      live = false;
    };
  }, [agentId, blocked, client, enabled, key, reply, supported]);

  useEffect(() => {
    if (!key && answer) setAnswer(null);
  }, [answer, key]);

  const dismiss = useCallback(() => {
    usedCurrent.current = false;
    setAnswer(null);
  }, []);

  const accept = useCallback(() => {
    usedCurrent.current = true;
    misses.current = 0;
    eligibleTurns.current = 0;
    setAnswer(null);
  }, []);

  return {
    suggestion: key && answer?.key === key ? answer.text : null,
    dismiss,
    accept,
  };
}
