import { useEffect, useRef } from "react";
import { usePendingQuestion } from "./pending-question";

/**
 * Puts a Quick Ask question in this new chat's composer and sends it once the composer can. If it
 * cannot be sent, the words stay in the composer for the person to finish.
 */
export function useQuestionSubmit(input: {
  draftId: string;
  hydrated: boolean;
  /** A send is already running, or the screen refuses one. */
  blocked: boolean | undefined;
  composer: { effectiveModelId: string; isModelLoading: boolean } | null;
  directory: string | null | undefined;
  replaceText: (text: string) => void;
  currentText: () => string;
  submit: (text: string) => void;
}): void {
  const { draftId, hydrated, replaceText, currentText, submit } = input;
  const ready =
    !input.blocked &&
    Boolean(input.composer?.effectiveModelId) &&
    !input.composer?.isModelLoading &&
    Boolean(input.directory);
  const pending = usePendingQuestion((state) =>
    state.pending?.draftId === draftId ? state.pending.text : null,
  );
  const placed = useRef<string | null>(null);

  useEffect(() => {
    if (pending === null || !hydrated) return;
    if (placed.current !== pending) {
      placed.current = pending;
      replaceText(pending);
      return;
    }
    if (!ready) return;
    usePendingQuestion.getState().take(draftId);
    // Words the person changed while it waited are theirs to send.
    if (currentText() === pending) submit(pending);
  }, [pending, hydrated, ready, replaceText, currentText, submit, draftId]);
}
