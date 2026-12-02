import AsyncStorage from "@react-native-async-storage/async-storage";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { z } from "zod";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";
import type { HostChatPending } from "./host-chat-sync";

const schema = z.object({
  pending: z.record(
    z.string(),
    z.object({
      workspaceKey: z.string().min(1),
      agentId: z.string().min(1),
      visible: z.boolean(),
      changeId: z.string().min(1).max(128),
    }),
  ),
});
// Durable gestures are independent of account snapshots and contain no chat content.
export const useHostChatSyncStore = create<{
  pending: HostChatPending;
  savePending(pending: HostChatPending): void;
}>()(
  persist(
    (set) => ({
      pending: {},
      savePending: (pending) => set({ pending }),
    }),
    {
      name: "host-chat-visibility-pending",
      storage: createValidatedPersistStorage(AsyncStorage, schema),
      partialize: ({ pending }) => ({ pending }),
    },
  ),
);
