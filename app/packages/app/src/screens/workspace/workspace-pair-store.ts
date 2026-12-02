import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import type { ActiveWorkspaceSelection } from "@/stores/navigation-active-workspace-store";

const SelectionSchema = z.strictObject({
  serverId: z.string().min(1).max(256),
  workspaceId: z.string().min(1).max(256),
});
export const WORKSPACE_PAIR_DRAG_TYPE = "application/x-amble-workspace";

export function parseWorkspacePairDragData(value: string): ActiveWorkspaceSelection | null {
  if (value.length > 1200) return null;
  try {
    return SelectionSchema.parse(JSON.parse(value));
  } catch {
    return null;
  }
}
const PersistedPairSchema = z.strictObject({
  secondary: SelectionSchema.nullable(),
  secondarySide: z.enum(["left", "right"]),
  leftFraction: z.number().min(0).max(1).default(0.5).catch(0.5),
});

export type WorkspacePairSide = "primary" | "secondary";

interface WorkspacePairState {
  secondary: ActiveWorkspaceSelection | null;
  secondarySide: "left" | "right";
  focusedSide: WorkspacePairSide;
  leftFraction: number;
  resize(leftFraction: number): void;
  openBeside(selection: ActiveWorkspaceSelection, side?: "left" | "right"): void;
  focus(side: WorkspacePairSide): void;
  closeBeside(): void;
}

/** The extra workspace and split preference persist; the route remains the primary workspace. */
export const useWorkspacePairStore = create<WorkspacePairState>()(
  persist(
    (set) => ({
      secondary: null,
      secondarySide: "right",
      focusedSide: "primary",
      leftFraction: 0.5,
      resize: (leftFraction) => {
        if (Number.isFinite(leftFraction))
          set({ leftFraction: Math.max(0, Math.min(1, leftFraction)) });
      },
      openBeside: (selection, side = "right") =>
        set({ secondary: selection, secondarySide: side, focusedSide: "secondary" }),
      focus: (side) => set((state) => (state.focusedSide === side ? state : { focusedSide: side })),
      closeBeside: () => set({ secondary: null, focusedSide: "primary" }),
    }),
    {
      name: "workspace-pair-state",
      version: 1,
      storage: createValidatedPersistStorage(AsyncStorage, PersistedPairSchema),
      partialize: (state) => ({
        secondary: state.secondary,
        secondarySide: state.secondarySide,
        leftFraction: state.leftFraction,
      }),
      merge: (persisted, current) => ({
        ...current,
        ...(persisted as z.infer<typeof PersistedPairSchema>),
        focusedSide: "primary",
      }),
    },
  ),
);
