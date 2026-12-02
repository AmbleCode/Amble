import AsyncStorage from "@/storage/legacy-key-storage";
import { create } from "zustand";
import { persist, type StateStorage } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import type { ThirdPartyAiProviderId } from "./providers";

const schema = z.object({
  grantedProviderIds: z.array(z.enum(["managed-voice"])).max(8),
});

// COMPAT(managedAiConsent): a device that granted the retired `managed-ai` id keeps a stored
// record naming it. Reading drops ids this build does not know; nothing is rejected or rewritten
// until the person changes a switch.
const storedSchema = z.object({
  grantedProviderIds: z
    .array(z.string())
    .max(16)
    .transform((ids) => ids.filter((id): id is "managed-voice" => id === "managed-voice")),
});

const EMPTY: readonly ThirdPartyAiProviderId[] = [];

/**
 * Remembered permission to share personal data with each third-party AI provider.
 *
 * Guideline 5.1.2(i) asks for explicit permission before the first share and an easy
 * way to withdraw it, so grants are per provider, persist across launches, and are
 * revoked from the provider settings rather than by clearing app data.
 */
export function createThirdPartyAiConsent(storage: StateStorage) {
  return create<{
    grantedProviderIds: ThirdPartyAiProviderId[];
    accept(id: ThirdPartyAiProviderId): void;
    revoke(id: ThirdPartyAiProviderId): void;
  }>()(
    persist(
      (set, get) => ({
        grantedProviderIds: [],
        accept: (id) => {
          if (get().grantedProviderIds.includes(id)) return;
          set(schema.parse({ grantedProviderIds: [...get().grantedProviderIds, id] }));
        },
        revoke: (id) => {
          if (!get().grantedProviderIds.includes(id)) return;
          set({
            grantedProviderIds: get().grantedProviderIds.filter((entry) => entry !== id),
          });
        },
      }),
      {
        name: "amble-third-party-ai-consent-v1",
        storage: createValidatedPersistStorage(storage, storedSchema),
        partialize: ({ grantedProviderIds }) => ({ grantedProviderIds }),
        merge: (saved, current) => {
          const parsed = storedSchema.safeParse(saved);
          return parsed.success ? { ...current, ...parsed.data } : current;
        },
      },
    ),
  );
}

export const useThirdPartyAiConsent = createThirdPartyAiConsent(AsyncStorage);

/** Whether every listed provider has a live grant. Non-reactive read. */
export function hasThirdPartyAiConsent(id: ThirdPartyAiProviderId): boolean {
  return useThirdPartyAiConsent.getState().grantedProviderIds.includes(id);
}

export { EMPTY as NO_GRANTS };
