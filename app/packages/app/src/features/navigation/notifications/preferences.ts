import AsyncStorage from "@/storage/legacy-key-storage";
import { useSyncExternalStore } from "react";
import { create } from "zustand";
import { persist, type StateStorage } from "zustand/middleware";
import { z } from "zod";
import type { NotificationMode } from "@getpaseo/protocol/agent-attention-notification";
import { createValidatedPersistStorage } from "@/storage/validated-persist-storage";

import {
  WorkspaceNotificationMutesSchema,
  type WorkspaceNotificationMutes,
} from "@getpaseo/protocol/workspace-notifications";
import {
  AgentNotificationMutesSchema,
  type AgentNotificationMutes,
} from "@getpaseo/protocol/agent-notifications";

/** Offered cadences, in minutes. Shortest first; a lone completion waits at most this long. */
export const COMPLETION_DIGEST_INTERVAL_MINUTES = [5, 15, 30] as const;
export const DEFAULT_COMPLETION_DIGEST_INTERVAL_MINUTES = 15;
export const MAX_COMPLETION_DIGEST_INTERVAL_MINUTES = 1440;

export const DEFAULT_COMPLETION_DIGEST: CompletionDigestPreferences = {
  enabled: false,
  intervalMinutes: DEFAULT_COMPLETION_DIGEST_INTERVAL_MINUTES,
};

/**
 * Opt-in grouping of routine finished work. `enabled` defaults to false so an
 * existing device keeps today's one-notification-per-completion behavior.
 */
export const CompletionDigestSchema = z.object({
  enabled: z.boolean().default(false),
  intervalMinutes: z
    .number()
    .int()
    .min(1)
    .max(MAX_COMPLETION_DIGEST_INTERVAL_MINUTES)
    .default(DEFAULT_COMPLETION_DIGEST_INTERVAL_MINUTES),
});
export type CompletionDigestPreferences = z.infer<typeof CompletionDigestSchema>;

const schema = z.object({
  mode: z.enum(["mine", "all", "off"]),
  workspaceMutes: z.record(z.string(), WorkspaceNotificationMutesSchema).default({}),
  agentMutes: z.record(z.string(), AgentNotificationMutesSchema).default({}),
  completionDigest: CompletionDigestSchema.default(DEFAULT_COMPLETION_DIGEST),
  mutedBots: z.record(z.string(), z.number()).default({}),
});
interface NotificationPreferences {
  mode: NotificationMode;
  workspaceMutes: Record<string, WorkspaceNotificationMutes>;
  agentMutes: Record<string, AgentNotificationMutes>;
  completionDigest: CompletionDigestPreferences;
  /** Bots set to "Nothing" on this device, and since when; chats they start later are muted too. */
  mutedBots: Record<string, number>;
  setBotMuted(botId: string, muted: boolean): void;
  setMode(mode: NotificationMode): void;
  muteWorkspace(serverId: string, workspaceId: string, until: number | null): void;
  resumeWorkspace(serverId: string, workspaceId: string): void;
  muteAgent(serverId: string, agentId: string, until: number | null): void;
  resumeAgent(serverId: string, agentId: string): void;
  setCompletionDigestEnabled(enabled: boolean): void;
  setCompletionDigestIntervalMinutes(intervalMinutes: number): void;
}
export function createNotificationPreferences(storage: StateStorage) {
  return create<NotificationPreferences>()(
    persist(
      (set) => ({
        mode: "all",
        workspaceMutes: {},
        agentMutes: {},
        completionDigest: DEFAULT_COMPLETION_DIGEST,
        mutedBots: {},
        setBotMuted: (botId, muted) =>
          set((state) => {
            const mutedBots = { ...state.mutedBots };
            if (muted) mutedBots[botId] = Date.now();
            else delete mutedBots[botId];
            return { mutedBots };
          }),
        setMode: (mode) => set({ mode: schema.parse({ mode }).mode }),
        muteWorkspace: (serverId, workspaceId, until) =>
          set((state) => ({
            workspaceMutes: {
              ...state.workspaceMutes,
              [serverId]: WorkspaceNotificationMutesSchema.parse({
                ...state.workspaceMutes[serverId],
                [workspaceId]: until,
              }),
            },
          })),
        resumeWorkspace: (serverId, workspaceId) =>
          set((state) => {
            const mutes = { ...state.workspaceMutes[serverId] };
            delete mutes[workspaceId];
            return { workspaceMutes: { ...state.workspaceMutes, [serverId]: mutes } };
          }),
        muteAgent: (serverId, agentId, until) =>
          set((state) => ({
            agentMutes: {
              ...state.agentMutes,
              [serverId]: AgentNotificationMutesSchema.parse({
                ...state.agentMutes[serverId],
                [agentId]: until,
              }),
            },
          })),
        resumeAgent: (serverId, agentId) =>
          set((state) => {
            const mutes = { ...state.agentMutes[serverId] };
            delete mutes[agentId];
            return { agentMutes: { ...state.agentMutes, [serverId]: mutes } };
          }),
        setCompletionDigestEnabled: (enabled) =>
          set((state) => ({
            completionDigest: CompletionDigestSchema.parse({
              ...state.completionDigest,
              enabled,
            }),
          })),
        setCompletionDigestIntervalMinutes: (intervalMinutes) =>
          set((state) => ({
            completionDigest: CompletionDigestSchema.parse({
              ...state.completionDigest,
              intervalMinutes,
            }),
          })),
      }),
      {
        name: "amble-notifications-v1",
        storage: createValidatedPersistStorage(storage, schema),
        partialize: ({ mode, workspaceMutes, agentMutes, completionDigest, mutedBots }) => ({
          mutedBots,
          mode,
          workspaceMutes,
          agentMutes,
          completionDigest,
        }),
        merge: (saved, current) => {
          const parsed = schema.safeParse(saved);
          return parsed.success ? { ...current, ...parsed.data } : current;
        },
      },
    ),
  );
}
export const useNotificationPreferences = createNotificationPreferences(AsyncStorage);
const subscribe = (notify: () => void) => {
  const start = useNotificationPreferences.persist.onHydrate(notify);
  const finish = useNotificationPreferences.persist.onFinishHydration(notify);
  return () => {
    start();
    finish();
  };
};
export function useNotificationPreferencesReady() {
  return useSyncExternalStore(
    subscribe,
    useNotificationPreferences.persist.hasHydrated,
    () => false,
  );
}

/** No default-all interval while an existing client's saved preference is loading. */
export async function waitForNotificationPreferences(): Promise<void> {
  if (useNotificationPreferences.persist.hasHydrated()) return;
  await new Promise<void>((resolve) => {
    const unsubscribe = useNotificationPreferences.persist.onFinishHydration(() => {
      unsubscribe();
      resolve();
    });
  });
}
