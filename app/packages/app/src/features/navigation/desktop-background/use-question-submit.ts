import { useEffect, useMemo, useRef } from "react";
import { usePendingQuestion } from "./pending-question";

/** The model a Quick Ask chat was set to start with. It is not saved as the person's own pick. */
export function useQuestionStart(draftId: string | undefined) {
  const model = usePendingQuestion((state) =>
    state.start && state.start.draftId === draftId ? state.start.model : null,
  );
  return useMemo(
    () =>
      model
        ? {
            provider: model.provider,
            model: model.model,
            ...(model.thinkingOptionId ? { thinkingOptionId: model.thinkingOptionId } : {}),
          }
        : undefined,
    [model],
  );
}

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
