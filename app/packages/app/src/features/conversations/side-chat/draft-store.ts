import { create } from "zustand";
import { normalizeSideChatAnchorText, type SideChatDraftMetadata } from "./model";

interface SideChatDraftState {
  draftsById: Record<string, SideChatDraftMetadata>;
  setSideChatDraft: (draftId: string, metadata: SideChatDraftMetadata) => void;
  getSideChatDraft: (draftId: string) => SideChatDraftMetadata | null;
  clearSideChatDraft: (draftId: string) => void;
}

export const useSideChatDraftStore = create<SideChatDraftState>((set, get) => ({
  draftsById: {},
  setSideChatDraft: (draftId, metadata) =>
    set((state) => ({
      draftsById: {
        ...state.draftsById,
        [draftId]: {
          sourceAgentId: metadata.sourceAgentId,
          anchorText: normalizeSideChatAnchorText(metadata.anchorText),
        },
      },
    })),
  getSideChatDraft: (draftId) => get().draftsById[draftId] ?? null,
  clearSideChatDraft: (draftId) =>
    set((state) => {
      if (!(draftId in state.draftsById)) return state;
      const next = { ...state.draftsById };
      delete next[draftId];
      return { draftsById: next };
    }),
}));
