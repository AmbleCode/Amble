import { create } from "zustand";

interface PendingQuestion {
  draftId: string;
  text: string;
}

/** A Quick Ask question on its way into a new chat's composer. Never persisted. */
export const usePendingQuestion = create<{
  pending: PendingQuestion | null;
  offer(question: PendingQuestion): void;
  take(draftId: string): void;
}>((set) => ({
  pending: null,
  offer: (pending) => set({ pending }),
  take: (draftId) =>
    set((state) => (state.pending?.draftId === draftId ? { pending: null } : state)),
}));
