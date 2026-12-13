// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ComposerTextSource } from "@/composer/text-source";
import { blockquote, quoteIntoDraft } from "@/composer/quote";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

interface QuotePreview {
  prefix: string;
  inserted: string;
  excerpt: string;
}

interface RewindComposerRestoreContextValue {
  completeRewind: (text: string) => void;
  /** Puts a message into the composer as a quote; null where nothing can be typed. */
  quoteMessage: ((text: string) => void) | null;
  quotePreview: QuotePreview | null;
  textSource: ComposerTextSource;
  removeQuote: () => void;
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
      }
      onRewindComplete(restoredComposerText);
    },
    [onRewindComplete, setText, textSource],
  );

  const [quotePreview, setQuotePreview] = useState<QuotePreview | null>(null);
  const quoteMessage = useCallback(
    (text: string) => {
      const quote = blockquote(text);
      if (!quote) return;
      const draft = textSource.getSnapshot();
      const prefix = draft.trimEnd();
      const next = quoteIntoDraft(text, draft);
      setQuotePreview({
        prefix,
        inserted: next.slice(prefix.length),
        excerpt: text.trim().replace(/\s+/g, " ").slice(0, 200),
      });
      setText(next);
    },
    [setText, textSource],
  );

  const removeQuote = useCallback(() => {
    if (!quotePreview) return;
    const insertedAt = quotePreview.prefix + quotePreview.inserted;
    const draft = textSource.getSnapshot();
    if (draft.startsWith(insertedAt)) {
      const reply = draft.slice(insertedAt.length);
      const separator = quotePreview.prefix && reply ? "\n\n" : "";
      setText(quotePreview.prefix + separator + reply);
    }
    setQuotePreview(null);
  }, [quotePreview, setText, textSource]);

  const value = useMemo(
    () => ({
      completeRewind,
      quoteMessage: canQuote ? quoteMessage : null,
      quotePreview: canQuote ? quotePreview : null,
      removeQuote,
      textSource,
    }),
    [canQuote, completeRewind, quoteMessage, quotePreview, removeQuote, textSource],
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
