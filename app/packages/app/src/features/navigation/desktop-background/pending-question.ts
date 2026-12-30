import { create } from "zustand";
import type { ModelChoiceValue } from "@/features/models/model-choice/model-choice";

interface PendingQuestion {
  draftId: string;
  text: string;
  /** The model Quick Ask is set to; null is the new chat's usual one. */
  model?: ModelChoiceValue | null;
}

/** A Quick Ask question on its way into a new chat's composer. Never persisted. */
export const usePendingQuestion = create<{
  pending: PendingQuestion | null;
  /** Outlives `take`, so the new chat keeps the model after the question is sent. */
  start: { draftId: string; model: ModelChoiceValue } | null;
  offer(question: PendingQuestion): void;
  take(draftId: string): void;
}>((set) => ({
  pending: null,
  start: null,
  offer: (pending) =>
    set({
      pending,
      start: pending.model ? { draftId: pending.draftId, model: pending.model } : null,
    }),
  take: (draftId) =>
    set((state) => (state.pending?.draftId === draftId ? { pending: null } : state)),
}));
