// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type { ComposerTextSource } from "@/composer/text-source";
import { quoteIntoDraft } from "@/composer/quote";
import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";

interface RewindComposerRestoreContextValue {
  completeRewind: (text: string) => void;
  /** Puts a message into the composer as a quote; null where nothing can be typed. */
  quoteMessage: ((text: string) => void) | null;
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

  const quoteMessage = useCallback(
    (text: string) => setText(quoteIntoDraft(text, textSource.getSnapshot())),
    [setText, textSource],
  );

  const value = useMemo(
    () => ({ completeRewind, quoteMessage: canQuote ? quoteMessage : null }),
    [canQuote, completeRewind, quoteMessage],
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
