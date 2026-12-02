import type {
  BackendAvailability,
  BackendEnsureInput,
  BackendEnsureResult,
  BackendInstance,
  BotPlacementBackend,
} from "./types.js";

export interface HostBotWorkspacePort {
  /** Existing owner: provisions or reuses the hidden song/Chords/bot-* workspace. */
  provision(input: { botId: string; hostWorkspaceHint?: string }): Promise<{ workspaceId: string }>;
}

/**
 * Current behaviour: the bot runs on the host in its hidden workspace. Agent
 * lifecycle stays with the agent manager, so stop/reset only forget the record.
 */
export function createHostBackend(port: HostBotWorkspacePort): BotPlacementBackend {
  const known = new Map<string, BackendInstance>();
  return {
    kind: "host",
    async availability(): Promise<BackendAvailability> {
      return { available: true };
    },
    async ensure(input: BackendEnsureInput): Promise<BackendEnsureResult> {
      const { workspaceId } = await port.provision({
        botId: input.botId,
        hostWorkspaceHint: input.hostWorkspaceHint,
      });
      const instance: BackendInstance = {
        botId: input.botId,
        instanceId: workspaceId,
        state: "running",
      };
      known.set(input.botId, instance);
      return { ok: true, instance, workspaceId };
    },
    async stop(botId: string): Promise<void> {
      known.delete(botId);
    },
    async reset(botId: string): Promise<BackendEnsureResult> {
      const existing = known.get(botId);
      if (!existing) return { ok: false, reason: "NO_RUNTIME", detail: "bot not placed on host" };
      return { ok: true, instance: existing, workspaceId: existing.instanceId };
    },
    async list(): Promise<readonly BackendInstance[]> {
      return [...known.values()];
    },
  };
}
