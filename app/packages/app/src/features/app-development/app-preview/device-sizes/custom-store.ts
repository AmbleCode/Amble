import AsyncStorage from "@/storage/legacy-key-storage";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import { CustomSizesSchema, validateCustomSize, type CustomSize } from "./custom-model";

interface CustomSizeStore {
  sizes: CustomSize[];
  add(draft: {
    name: string;
    width: string;
    height: string;
  }): { size: CustomSize; error?: never } | { error: string; size?: never };
  remove(id: string): void;
}

/** Device-local templates; browser viewport selection remains owned by the browser store. */
export const useCustomSizeStore = create<CustomSizeStore>()(
  persist(
    (set, get) => ({
      sizes: [],
      add: (draft) => {
        const result = validateCustomSize(draft, get().sizes);
        if (!result.value) return { error: result.error };
        const id =
          typeof globalThis.crypto?.randomUUID === "function"
            ? globalThis.crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
        const size: CustomSize = { ...result.value, id: `custom-${id}` };
        set((state) => ({ sizes: [...state.sizes, size] }));
        return { size };
      },
      remove: (id) => set((state) => ({ sizes: state.sizes.filter((size) => size.id !== id) })),
    }),
    {
      name: "amble-preview-custom-sizes",
      storage: createValidatedPersistStorage(AsyncStorage, CustomSizesSchema),
      partialize: ({ sizes }) => ({ sizes }),
    },
  ),
);
