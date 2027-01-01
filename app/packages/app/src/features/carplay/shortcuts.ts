import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import AsyncStorage from "@/storage/legacy-key-storage";
import { CARPLAY_MAX_SHORTCUTS } from "./model";

/** A prompt the driver sends with one tap. Kept on this phone, like the other car settings. */
export interface CarPlayShortcut {
  id: string;
  title: string;
  prompt: string;
}

interface CarPlayShortcutState {
  shortcuts: CarPlayShortcut[];
  /** Call the selected Bot as soon as CarPlay opens. */
  callOnOpen: boolean;
  setCallOnOpen: (value: boolean) => void;
  /** Let a spoken phrase approve one short command during a car call. Off unless chosen. */
  allowByVoice: boolean;
  setAllowByVoice: (value: boolean) => void;
  add: () => void;
  change: (id: string, patch: Partial<Pick<CarPlayShortcut, "title" | "prompt">>) => void;
  remove: (id: string) => void;
}

export const useCarPlayShortcuts = create<CarPlayShortcutState>()(
  persist(
    (set) => ({
      shortcuts: [],
      callOnOpen: false,
      setCallOnOpen: (callOnOpen) => set({ callOnOpen }),
      allowByVoice: false,
      setAllowByVoice: (allowByVoice) => set({ allowByVoice }),
      add: () =>
        set((state) =>
          state.shortcuts.length >= CARPLAY_MAX_SHORTCUTS
            ? state
            : {
                shortcuts: [
                  ...state.shortcuts,
                  { id: `s${Date.now().toString(36)}`, title: "", prompt: "" },
                ],
              },
        ),
      change: (id, patch) =>
        set((state) => ({
          shortcuts: state.shortcuts.map((row) => (row.id === id ? { ...row, ...patch } : row)),
        })),
      remove: (id) =>
        set((state) => ({ shortcuts: state.shortcuts.filter((row) => row.id !== id) })),
    }),
    { name: "amble.carplay.shortcuts.v1", storage: createJSONStorage(() => AsyncStorage) },
  ),
);

/** The shortcuts the car can run: those with a name and something to say. */
export function usableShortcuts(rows: readonly CarPlayShortcut[]): CarPlayShortcut[] {
  return rows.filter((row) => row.title.trim() && row.prompt.trim());
}
