import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { persist, type StateStorage } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import { DEFAULT_ARTIFACT_FILTERS, type ArtifactFilters } from "./model";
import { normalizeArtifactKey } from "./identity";

const persistedSchema = z.strictObject({
  favorites: z.array(z.string()),
});

interface ArtifactPreferences {
  favorites: string[];
  filters: ArtifactFilters;
  setFilters: (patch: Partial<ArtifactFilters>) => void;
  clearFilters: () => void;
  toggleFavorite: (key: string) => void;
}

export function createArtifactPreferences(storage: StateStorage) {
  return create<ArtifactPreferences>()(
    persist(
      (set) => ({
        favorites: [],
        filters: { ...DEFAULT_ARTIFACT_FILTERS },
        setFilters: (patch) => set((state) => ({ filters: { ...state.filters, ...patch } })),
        clearFilters: () => set({ filters: { ...DEFAULT_ARTIFACT_FILTERS } }),
        toggleFavorite: (key) =>
          set((state) => {
            const identity = normalizeArtifactKey(key);
            const favorites = [...new Set(state.favorites.map(normalizeArtifactKey))];
            return {
              favorites: favorites.includes(identity)
                ? favorites.filter((favorite) => favorite !== identity)
                : [...favorites, identity],
            };
          }),
      }),
      {
        name: "artifact-library-favorites",
        version: 1,
        storage: createValidatedPersistStorage(storage, persistedSchema),
        merge: (persisted, current) => ({
          ...current,
          favorites: [
            ...new Set(persistedSchema.parse(persisted).favorites.map(normalizeArtifactKey)),
          ],
        }),
        // Only favorite identities are durable. No file bytes, tokens or transcript cache.
        partialize: ({ favorites }) => ({ favorites }),
      },
    ),
  );
}

export const useArtifactPreferences = createArtifactPreferences(AsyncStorage);
