import { useCallback, useMemo, useRef, useState } from "react";
import { ComposerSubmitRedirected } from "@/composer/submit-redirect";
import { useBotMentions } from "./context";
import {
  applySuggestion,
  mentionErrorMessage,
  mentionQuery,
  resolveMention,
  suggestBots,
  type MentionBot,
} from "./parse";

interface TextRequest {
  key: string;
  text: string;
}

/**
 * Everything a bot composer needs for `@Bot` addressing, kept out of the composer itself:
 * what to show under it, how to fill a choice back in, and the check to run before sending.
 * Outside a Bots workspace it does nothing and `@` stays ordinary text.
 */
export function useComposerMentions({
  dotId,
  onChangeText,
  textRequest,
  onTextRequestApplied,
}: {
  dotId: string;
  onChangeText(text: string): void;
  textRequest?: TextRequest;
  onTextRequestApplied?(key: string): void;
}) {
  const mentions = useBotMentions();
  const [text, setText] = useState("");
  const [local, setLocal] = useState<TextRequest | null>(null);
  const sequence = useRef(0);
  const bots = mentions?.bots;
  const request = useCallback(
    (next: string) => {
      sequence.current += 1;
      setLocal({ key: `mention:${dotId}:${sequence.current}`, text: next });
    },
    [dotId],
  );
  const change = useCallback(
    (next: string) => {
      setText(next);
      onChangeText(next);
    },
    [onChangeText],
  );
  const suggestions = useMemo(() => {
    const query = bots ? mentionQuery(text) : null;
    if (query === null || !bots) return [];
    return suggestBots(
      query,
      bots.filter((bot) => bot.id !== dotId),
    );
  }, [bots, text, dotId]);
  const pick = useCallback(
    (bot: MentionBot) => {
      const next = applySuggestion(text, bot);
      setText(next);
      onChangeText(next);
      request(next);
    },
    [text, onChangeText, request],
  );
  const applied = useCallback(
    (key: string) => {
      if (local?.key === key) setLocal(null);
      else onTextRequestApplied?.(key);
    },
    [local, onTextRequestApplied],
  );
  /** Throws to stop the send: either an inline error, or a quiet redirect once routed. */
  const guardSubmit = useCallback(
    (message: string) => {
      if (!mentions) return;
      const resolution = resolveMention(message, mentions.bots);
      if (resolution.kind === "routed" && resolution.bot.id === dotId) return;
      const failure = mentionErrorMessage(resolution);
      if (failure) throw new Error(failure);
      if (resolution.kind !== "routed") return;
      // The message leaves this composer with the bot it was addressed to; its own draft stays.
      change("");
      request("");
      mentions.route(resolution.bot.id, resolution.rest);
      throw new ComposerSubmitRedirected();
    },
    [mentions, dotId, change, request],
  );
  return {
    suggestions,
    pick,
    guardSubmit,
    onChangeText: change,
    textRequest: local ?? textRequest,
    onTextRequestApplied: applied,
  };
}
