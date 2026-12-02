// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { create } from "zustand";
import type { AddProjectIntent } from "@/features/navigation/add-project-entries/intent/index";

export interface AddProjectFlowRequest {
  id: number;
  preferredHostId?: string;
  intent?: AddProjectIntent;
}

interface AddProjectFlowStoreState {
  request: AddProjectFlowRequest | null;
  /** The parent directory last used to clone or create a project, per host, for this session. */
  lastLocationByHost: Record<string, string>;
  open: (preferredHostId?: string, intent?: AddProjectIntent) => void;
  close: () => void;
  rememberLocation: (hostId: string, location: string) => void;
}

let nextRequestId = 1;

export const useAddProjectFlowStore = create<AddProjectFlowStoreState>((set) => ({
  request: null,
  lastLocationByHost: {},
  open: (preferredHostId, intent) => {
    set({
      request: {
        id: nextRequestId++,
        ...(preferredHostId ? { preferredHostId } : {}),
        ...(intent ? { intent } : {}),
      },
    });
  },
  close: () => set({ request: null }),
  rememberLocation: (hostId, location) =>
    set((state) => ({ lastLocationByHost: { ...state.lastLocationByHost, [hostId]: location } })),
}));
