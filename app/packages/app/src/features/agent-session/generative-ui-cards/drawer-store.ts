import { create } from "zustand";

interface GenerativeUiDrawerState {
  /** The computer whose options are shown; kept after closing so the sheet can animate out. */
  serverId: string | null;
  visible: boolean;
  open(serverId: string): void;
  close(): void;
}

export const useGenerativeUiDrawerStore = create<GenerativeUiDrawerState>((set) => ({
  serverId: null,
  visible: false,
  open: (serverId) => set({ serverId, visible: true }),
  close: () => set({ visible: false }),
}));
