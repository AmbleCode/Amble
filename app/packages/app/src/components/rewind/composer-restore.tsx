// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { AttachmentMetadata, UserComposerAttachment } from "@/attachments/types";
import type { AgentInputDraft } from "@/composer/draft/input-draft";
import { addingQuote, quotedMessage, type ReplyReference } from "@/composer/quote";
import type { UserMessageItem } from "@/types/stream";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

type RewoundMessage = Pick<UserMessageItem, "text" | "attachments"> & {
  images?: AttachmentMetadata[];
};

interface RewindComposerRestoreContextValue {
  completeRewind: (message: RewoundMessage) => void;
  /** Adds a message to the composer's waiting quotes; null where nothing can be typed. */
  quoteMessage: ((text: string) => void) | null;
  /** Quotes waiting to travel with the next message. */
  quotes: ReplyReference[];
  removeQuote: (index: number) => void;
  setQuoteComment: (index: number, comment: string) => void;
  clearQuotes: () => void;
  /** The message with its waiting quotes (and notes) wrapped around it. */
  wrapWithQuotes: ((text: string) => string) | null;
}

interface RewindComposerRestoreProviderProps {
  restoreIfEmpty: AgentInputDraft["restoreIfEmpty"];
  onRewindComplete: (restoredComposerText: boolean) => void;
  canQuote?: boolean;
  children: ReactNode;
}

const RewindComposerRestoreContext = createContext<RewindComposerRestoreContextValue | null>(null);

export function composeRewoundAttachments(message: RewoundMessage): UserComposerAttachment[] {
  const attachments: UserComposerAttachment[] = (message.images ?? []).map((metadata) => ({
    kind: "image",
    metadata,
  }));
  for (const attachment of message.attachments ?? []) {
    if (attachment.type === "uploaded_file") {
      attachments.push({ kind: "file", attachment });
    } else {
      attachments.push({ kind: "agent_attachment", attachment });
    }
  }
  return attachments;
}

export function RewindComposerRestoreProvider({
  restoreIfEmpty,
  onRewindComplete,
  canQuote = false,
  children,
}: RewindComposerRestoreProviderProps) {
  const [quotes, setQuotes] = useState<ReplyReference[]>([]);

  const completeRewind = useCallback(
    (message: RewoundMessage) => {
      const restored = restoreIfEmpty({
        text: message.text,
        attachments: composeRewoundAttachments(message),
      });
      if (restored) setQuotes([]);
      onRewindComplete(restored && message.text.length > 0);
    },
    [onRewindComplete, restoreIfEmpty],
  );

  const quoteMessage = useCallback((text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setQuotes((current) => addingQuote(current, { text: trimmed }));
  }, []);

  const removeQuote = useCallback((index: number) => {
    setQuotes((current) => current.filter((_, i) => i !== index));
  }, []);

  const setQuoteComment = useCallback((index: number, comment: string) => {
    setQuotes((current) =>
      current.map((quote, i) => (i === index ? { ...quote, comment } : quote)),
    );
  }, []);

  const clearQuotes = useCallback(() => setQuotes([]), []);
  const wrapWithQuotes = useCallback((text: string) => quotedMessage(quotes, text), [quotes]);

  const value = useMemo(
    () => ({
      completeRewind,
      quoteMessage: canQuote ? quoteMessage : null,
      quotes: canQuote ? quotes : [],
      removeQuote,
      setQuoteComment,
      clearQuotes,
      wrapWithQuotes: canQuote ? wrapWithQuotes : null,
    }),
    [
      canQuote,
      clearQuotes,
      completeRewind,
      quoteMessage,
      quotes,
      removeQuote,
      setQuoteComment,
      wrapWithQuotes,
    ],
  );

  return (
    <RewindComposerRestoreContext.Provider value={value}>
      {children}
    </RewindComposerRestoreContext.Provider>
  );
}

export function useRewindComposerRestore(): RewindComposerRestoreContextValue | null {
  return useContext(RewindComposerRestoreContext);
}
