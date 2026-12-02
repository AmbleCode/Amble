import { create } from "zustand";
import type { RemoteViewingDenial } from "./classify";

/**
 * The one notice in view. Failure paths that only have a toast slot (starting a
 * preview, tapping a Library app) post here; the host component renders it once.
 * In-memory only, replaced by the newest denial, and cleared by Dismiss.
 */
interface RemoteViewingNoticeState {
  denial: RemoteViewingDenial | null;
  show(denial: RemoteViewingDenial): void;
  dismiss(): void;
}

export const useRemoteViewingNotice = create<RemoteViewingNoticeState>((set) => ({
  denial: null,
  show: (denial) => set({ denial }),
  dismiss: () => set({ denial: null }),
}));
