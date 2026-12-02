import { create } from "zustand";

/** An app viewport captured by the native viewer for the in-app tools. */
export interface PreviewHeldCapture {
  serverId: string;
  workspaceId: string;
  dataUrl: string;
}

interface PreviewCaptureState {
  /**
   * iOS captures the viewport while the viewer is still visible (its modal leaves for
   * the tools sheet), so the sheet gets a ready image instead of asking a suspended
   * viewer for one. Android requests a live capture instead and leaves this empty.
   */
  held: PreviewHeldCapture | null;
  /** A capture the crop editor is currently editing. */
  crop: PreviewHeldCapture | null;
  setHeld(capture: PreviewHeldCapture): void;
  clearHeld(): void;
  openCrop(capture: PreviewHeldCapture): void;
  closeCrop(): void;
}

export const usePreviewCaptureStore = create<PreviewCaptureState>((set) => ({
  held: null,
  crop: null,
  setHeld: (capture) => set({ held: capture }),
  clearHeld: () => set({ held: null }),
  openCrop: (capture) => set({ crop: capture }),
  closeCrop: () => set({ crop: null }),
}));
