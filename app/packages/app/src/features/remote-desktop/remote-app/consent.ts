import AsyncStorage from "@/storage/legacy-key-storage";
import { create } from "zustand";
import { persist, type StateStorage } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";

/**
 * Remembered, per-host acknowledgement before the first remote-desktop session.
 *
 * App Review 2.5.14 asks for explicit consent and a visible indicator while a
 * screen is being captured. This store records the consent; the indicator renders
 * while a session is open (`remoteDesktopSession.consent.live`). `serverId` is the host
 * identity, so a renamed host keeps its grant.
 */
const schema = z.object({ acceptedServerIds: z.array(z.string().min(1)).max(256) });

export function createRemoteDesktopConsent(storage: StateStorage) {
  return create<{
    acceptedServerIds: string[];
    accept(serverId: string): void;
  }>()(
    persist(
      (set, get) => ({
        acceptedServerIds: [],
        accept: (serverId) => {
          if (get().acceptedServerIds.includes(serverId)) return;
          set(schema.parse({ acceptedServerIds: [...get().acceptedServerIds, serverId] }));
        },
      }),
      {
        name: "amble-remote-desktop-consent-v1",
        storage: createValidatedPersistStorage(storage, schema),
        partialize: ({ acceptedServerIds }) => ({ acceptedServerIds }),
        merge: (saved, current) => {
          const parsed = schema.safeParse(saved);
          return parsed.success ? { ...current, ...parsed.data } : current;
        },
      },
    ),
  );
}

export const useRemoteDesktopConsent = createRemoteDesktopConsent(AsyncStorage);

/** Non-reactive consent check for a send/open boundary. */
export function hasRemoteDesktopConsent(serverId: string): boolean {
  return useRemoteDesktopConsent.getState().acceptedServerIds.includes(serverId);
}
