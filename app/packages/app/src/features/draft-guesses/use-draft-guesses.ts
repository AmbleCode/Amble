// Adapted from Hermes Conduit (MIT, Copyright (c) 2026 Hermes Conduit, github.com/kaishi00/hermes-conduit-desktop):
// `usePredictions` (`askDraft`) in src/renderer/src/state/usePredictions.ts and draft pause effect in Composer.tsx.
// Modified by Amble: integrates with ComposerTextSource and `/guess-draft` out-of-band host capability.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { generateMessageId } from "@/types/stream";
import { readSideAnswer } from "@/composer/side-question";
import type { ComposerTextSource } from "@/composer/text-source";
import { useSessionStore } from "@/stores/session-store";
import {
  isDraftAskable,
  parseDraftGuesses,
  type DraftGuessesResult,
  type DraftPauseDelayMs,
} from "./model";

interface DraftGuessesClient {
  sendAgentMessage(
    agentId: string,
    text: string,
    options?: { messageId?: string; images?: never[]; attachments?: never[] },
  ): Promise<unknown>;
}

const EMPTY_GUESSES: DraftGuessesResult = { next: [], replies: [] };

/**
 * Guesses while typing: when the user pauses on a non-command draft of at least 3 characters,
 * asks the host out of band for short continuations and complete message suggestions.
 * Off by default and gated by the host's `draftGuesses` capability.
 */
export function useDraftGuesses(input: {
  serverId: string;
  agentId: string;
  enabled: boolean;
  delayMs: DraftPauseDelayMs;
  blocked: boolean;
  textSource: ComposerTextSource;
  client: DraftGuessesClient | null;
}) {
  const { serverId, agentId, enabled, delayMs, blocked, textSource, client } = input;
  const supported = useSessionStore(
    (state) =>
      (state.sessions[serverId]?.serverInfo?.features as { draftGuesses?: boolean } | undefined)
        ?.draftGuesses === true,
  );
  const draft = useSyncExternalStore(textSource.subscribe, textSource.getSnapshot);
  const [answer, setAnswer] = useState<(DraftGuessesResult & { draft: string }) | null>(null);
  const askedDraft = useRef<string | null>(null);
  const latestDraft = useRef(draft);
  latestDraft.current = draft;

  useEffect(() => {
    askedDraft.current = null;
    setAnswer(null);
  }, [agentId, serverId]);

  useEffect(() => {
    if (answer && answer.draft !== draft) setAnswer(null);
    if (!enabled || !supported || !client || blocked || !isDraftAskable(draft)) return;
    if (askedDraft.current === draft) return;

    let live = true;
    const targetDraft = draft;
    const timer = setTimeout(() => {
      askedDraft.current = targetDraft;
      void (async () => {
        try {
          const result = await client.sendAgentMessage(agentId, `/guess-draft ${targetDraft}`, {
            messageId: generateMessageId(),
            images: [],
            attachments: [],
          });
          const parsed = parseDraftGuesses(readSideAnswer(result));
          if (
            live &&
            latestDraft.current === targetDraft &&
            (parsed.next.length > 0 || parsed.replies.length > 0)
          ) {
            setAnswer({ draft: targetDraft, ...parsed });
          }
        } catch {
          // Typing keeps working normally when draft guesses fail or are superseded.
        }
      })();
    }, delayMs);

    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [agentId, answer, blocked, client, delayMs, draft, enabled, supported]);

  const dismiss = useCallback(() => setAnswer(null), []);
  const active =
    enabled && supported && !blocked && answer && answer.draft === draft ? answer : null;

  return {
    draft,
    next: active ? active.next : EMPTY_GUESSES.next,
    replies: active ? active.replies : EMPTY_GUESSES.replies,
    dismiss,
  };
}
