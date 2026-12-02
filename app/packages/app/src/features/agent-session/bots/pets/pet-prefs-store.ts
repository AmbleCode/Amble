import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { clampPetScale, PET_SCALE_DEFAULT } from "./pet-state";

export interface PetScreenBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface PetPrefsState {
  /** Show the selected bot's pet floating over the Bots workspace. Off until chosen. */
  floating: boolean;
  /** Let the floating pet wander along the bottom while its bot is idle. */
  roam: boolean;
  scale: number;
  /**
   * Bots whose pet lives in its own window on the desktop (desktop app only), by bot id. The value
   * is where that window was last left, in screen coordinates, or null before it has been placed.
   */
  pinned: Record<string, PetScreenBounds | null>;
  /** Where the person dropped it, as fractions of the window so it survives a resize. */
  position: { x: number; y: number } | null;
  setFloating(value: boolean): void;
  setRoam(value: boolean): void;
  setScale(value: number): void;
  /** Pin or unpin a bot's pet on the desktop. Unpinning forgets where its window was. */
  setPinned(botId: string, value: boolean): void;
  setPinnedBounds(botId: string, bounds: PetScreenBounds | null): void;
  setPosition(value: { x: number; y: number } | null): void;
}

/** Device-local. A pet is cosmetic, so none of this reaches the host or another device. */
export const usePetPrefsStore = create<PetPrefsState>()(
  persist(
    (set) => ({
      floating: false,
      roam: false,
      scale: PET_SCALE_DEFAULT,
      pinned: {},
      position: null,
      setFloating: (floating) => set({ floating }),
      setRoam: (roam) => set({ roam }),
      setScale: (scale) => set({ scale: clampPetScale(scale) }),
      setPinned: (botId, value) =>
        set((current) => {
          if (value) {
            return botId in current.pinned
              ? current
              : { pinned: { ...current.pinned, [botId]: null } };
          }
          if (!(botId in current.pinned)) return current;
          const { [botId]: _removed, ...rest } = current.pinned;
          return { pinned: rest };
        }),
      setPinnedBounds: (botId, bounds) =>
        set((current) =>
          botId in current.pinned ? { pinned: { ...current.pinned, [botId]: bounds } } : current,
        ),
      setPosition: (position) => set({ position }),
    }),
    {
      name: "bot-pet-prefs",
      version: 2,
      storage: createJSONStorage(() => AsyncStorage),
      // Version 1 kept one device-wide pop-out (popped, overlayBounds) for whichever bot was
      // selected. A pin belongs to a bot, so the old switch is dropped and set again per bot.
      migrate: (persisted) => {
        const {
          popped: _popped,
          overlayBounds: _bounds,
          ...rest
        } = (persisted ?? {}) as Record<string, unknown>;
        return { ...rest, pinned: {} } as unknown as PetPrefsState;
      },
    },
  ),
);
