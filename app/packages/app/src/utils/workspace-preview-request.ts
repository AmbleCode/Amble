import { create } from "zustand";

export const WORKSPACE_PREVIEW_REQUEST_TTL_MS = 60_000;

export interface WorkspacePreviewRequest {
  id: number;
  serverId: string;
  workspaceId: string;
  scriptName: string;
  createdAt: number;
}

interface WorkspacePreviewRequestState {
  request: WorkspacePreviewRequest | null;
  requestPreview: (input: { serverId: string; workspaceId: string; scriptName: string }) => void;
  consumePreviewRequest: (id: number) => void;
  reset: () => void;
}

let nextRequestId = 1;

export const useWorkspacePreviewRequestStore = create<WorkspacePreviewRequestState>((set) => ({
  request: null,
  requestPreview: ({ serverId, workspaceId, scriptName }) =>
    set({
      request: {
        id: nextRequestId++,
        serverId,
        workspaceId,
        scriptName,
        createdAt: Date.now(),
      },
    }),
  consumePreviewRequest: (id) =>
    set((state) => (state.request?.id === id ? { request: null } : state)),
  reset: () => set({ request: null }),
}));

export function requestWorkspacePreview(input: {
  serverId: string;
  workspaceId: string;
  scriptName: string;
}): void {
  useWorkspacePreviewRequestStore.getState().requestPreview(input);
}
