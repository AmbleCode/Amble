// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ComposerTextSource } from "@/composer/text-source";
import { addingQuote, quotedMessage, type ReplyReference } from "@/composer/quote";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

interface RewindComposerRestoreContextValue {
  completeRewind: (text: string) => void;
  /** Adds a message to the composer's waiting quotes; null where nothing can be typed. */
  quoteMessage: ((text: string) => void) | null;
  /** Quotes waiting to travel with the next message. */
  quotes: ReplyReference[];
  removeQuote: (index: number) => void;
  setQuoteComment: (index: number, comment: string) => void;
  clearQuotes: () => void;
  /** The message with its waiting quotes (and notes) wrapped around it. */
  wrapWithQuotes: ((text: string) => string) | null;
  textSource: ComposerTextSource;
}

interface RewindComposerRestoreProviderProps {
  textSource: ComposerTextSource;
  setText: (text: string) => void;
  onRewindComplete: (restoredComposerText: boolean) => void;
  canQuote?: boolean;
  children: ReactNode;
}

const RewindComposerRestoreContext = createContext<RewindComposerRestoreContextValue | null>(null);

export function restoreComposerTextIfEmpty(input: {
  currentText: string;
  rewoundText: string;
}): string {
  if (input.currentText.length > 0) {
    return input.currentText;
  }
  return input.rewoundText;
}

export function RewindComposerRestoreProvider({
  textSource,
  setText,
  onRewindComplete,
  canQuote = false,
  children,
}: RewindComposerRestoreProviderProps) {
  const [quotes, setQuotes] = useState<ReplyReference[]>([]);

  const completeRewind = useCallback(
    (rewoundText: string) => {
      const currentText = textSource.getSnapshot();
      const nextText = restoreComposerTextIfEmpty({
        currentText: currentText,
        rewoundText,
      });
      const restoredComposerText = nextText !== currentText;
      if (restoredComposerText) {
        setText(nextText);
        setQuotes([]);
      }
      onRewindComplete(restoredComposerText);
    },
    [onRewindComplete, setText, textSource],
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
      textSource,
    }),
    [
      canQuote,
      clearQuotes,
      completeRewind,
      quoteMessage,
      quotes,
      removeQuote,
      setQuoteComment,
      textSource,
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
