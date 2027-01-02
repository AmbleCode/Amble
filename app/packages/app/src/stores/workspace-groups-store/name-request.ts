import { create } from "zustand";

/** A menu closes as its item is picked, so the name sheet it opens is owned by the list. */
export type WorkspaceGroupNameRequest =
  | { mode: "create"; projectKey: string; workspaceKey?: string }
  | { mode: "rename"; projectKey: string; groupId: string; name: string };

export const useWorkspaceGroupNameRequest = create<{
  request: WorkspaceGroupNameRequest | null;
  open(request: WorkspaceGroupNameRequest): void;
  close(): void;
}>((set) => ({
  request: null,
  open: (request) => set({ request }),
  close: () => set({ request: null }),
}));
