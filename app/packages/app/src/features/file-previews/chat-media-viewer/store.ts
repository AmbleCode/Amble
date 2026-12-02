import { create } from "zustand";

export type ChatMediaKind = "image" | "video" | "audio";

export interface ChatMediaViewerRequest {
  serverId: string;
  workspaceRoot: string;
  /** Absolute host path. The viewer resolves it through the host gateways. */
  path: string;
  kind: ChatMediaKind;
  label: string;
}

interface ChatMediaViewerState {
  request: ChatMediaViewerRequest | null;
  open(request: ChatMediaViewerRequest): void;
  close(): void;
}

export const useChatMediaViewerStore = create<ChatMediaViewerState>((set) => ({
  request: null,
  open: (request) => set({ request }),
  close: () => set({ request: null }),
}));
