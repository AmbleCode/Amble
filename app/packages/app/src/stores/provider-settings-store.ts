// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { create } from "zustand";
import type { ProviderSheetFrame } from "@/provider-settings";

interface ProviderSettingsTarget {
  serverId: string;
  provider: string;
  overlayParentLayer?: number;
  /** The opening surface's size for the sheet; the default overlay size without one. */
  frame?: ProviderSheetFrame;
}

interface ProviderSettingsStoreState {
  serverId: string | null;
  provider: string | null;
  overlayParentLayer: number;
  frame: ProviderSheetFrame | undefined;
  visible: boolean;
  open: (target: ProviderSettingsTarget) => void;
  close: () => void;
}

export const useProviderSettingsStore = create<ProviderSettingsStoreState>()((set) => ({
  serverId: null,
  provider: null,
  overlayParentLayer: 0,
  frame: undefined,
  visible: false,
  open: ({ serverId, provider, overlayParentLayer = 0, frame }) => {
    set({ serverId, provider, overlayParentLayer, frame, visible: true });
  },
  close: () => {
    set({ visible: false });
  },
}));
