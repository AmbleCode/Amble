import { create } from "zustand";
interface ToolsState {
  target: { serverId: string; workspaceId: string } | null;
  open(serverId: string, workspaceId: string): void;
  close(): void;
}
// Only sheet visibility. Mobile panel selection, tabs and drafts retain their existing owners.
export const useMobileToolsState = create<ToolsState>((set) => ({
  target: null,
  open: (serverId, workspaceId) => set({ target: { serverId, workspaceId } }),
  close: () => set({ target: null }),
}));
