import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { persist, type StateStorage } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import { getDetachedWindowStorage } from "@/workspace-tabs/detached-window-storage";

export type ExplorerSide = "left" | "right";

const placementSchema = z.strictObject({
  sideByWorkspace: z.record(z.string(), z.enum(["left", "right"])),
});

interface ExplorerPlacementStore {
  sideByWorkspace: Record<string, ExplorerSide>;
  /** Null restores the existing automatic placement. */
  setSide: (workspaceKey: string, side: ExplorerSide | null) => void;
}

export function createExplorerPlacementStore(
  storage: StateStorage = getDetachedWindowStorage() ?? AsyncStorage,
) {
  return create<ExplorerPlacementStore>()(
    persist(
      (set) => ({
        sideByWorkspace: {},
        setSide: (workspaceKey, side) => {
          if (!workspaceKey.trim()) return;
          set((state) => {
            if ((state.sideByWorkspace[workspaceKey] ?? null) === side) return state;
            const sideByWorkspace = { ...state.sideByWorkspace };
            if (side === null) delete sideByWorkspace[workspaceKey];
            else sideByWorkspace[workspaceKey] = side;
            return { sideByWorkspace };
          });
        },
      }),
      {
        // Older releases validate layout blobs strictly. Keep this additive preference
        // separate so opening an older client cannot discard the person's saved tabs.
        name: "workspace-explorer-placement",
        storage: createValidatedPersistStorage(storage, placementSchema),
        partialize: (state) => ({ sideByWorkspace: state.sideByWorkspace }),
      },
    ),
  );
}

export const useExplorerPlacementStore = createExplorerPlacementStore();

export { resolveOverlayPanelWidth } from "./overlay-fit";
