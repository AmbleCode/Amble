import type { AgentTimelineFetchResult } from "../../../server/agent/agent-timeline-store-types.js";
import { resolveAgentHistoryCacheIdentity, type AgentHistoryCacheRecord } from "./identity.js";
import type { AgentHistoryCache } from "./store.js";

export interface AgentHistoryCacheRuntimeOptions {
  cache: AgentHistoryCache;
  readRecord(agentId: string): Promise<AgentHistoryCacheRecord | null>;
  resolveProjectId(workspaceId: string | null): Promise<string | null>;
  onError?(operation: "save" | "delete" | "prune"): void;
  delayMs?: number;
}

/** Coalesces regenerable snapshots without delaying the canonical timeline. */
export function createAgentHistoryCacheRuntime(options: AgentHistoryCacheRuntimeOptions) {
  interface Pending {
    agent: AgentHistoryCacheRecord & { id: string };
    snapshot: AgentTimelineFetchResult;
    generation: number;
  }
  const generations = new Map<string, number>();
  const pending = new Map<string, Pending>();
  const operations = new Set<Promise<void>>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let disposed = false;

  const generation = (id: string) => generations.get(id) ?? 0;
  const track = (operation: Promise<void>, kind: "save" | "delete" | "prune") => {
    const handled = operation.catch(() => options.onError?.(kind));
    operations.add(handled);
    void handled.then(() => operations.delete(handled));
  };
  track(options.cache.prune(), "prune");
  const cleanupTimer = setInterval(() => track(options.cache.prune(), "prune"), 60 * 60 * 1000);
  cleanupTimer.unref?.();
  const save = async ({ agent, snapshot, generation: version }: Pending) => {
    const projectId = await options.resolveProjectId(agent.workspaceId ?? null);
    if (generation(agent.id) !== version) return;
    const identity = resolveAgentHistoryCacheIdentity(agent, projectId);
    if (!identity) return;
    const current = await options.readRecord(agent.id);
    if (generation(agent.id) !== version || !current) return;
    const currentIdentity = resolveAgentHistoryCacheIdentity(current, projectId);
    if (JSON.stringify(currentIdentity) !== JSON.stringify(identity)) return;
    await options.cache.put(agent.id, identity, snapshot);
  };
  const drain = () => {
    if (timer) clearTimeout(timer);
    timer = undefined;
    const batch = [...pending.values()];
    pending.clear();
    for (const value of batch) track(save(value), "save");
  };
  const flush = async () => {
    drain();
    while (operations.size > 0 || pending.size > 0) {
      await Promise.all(operations);
      drain();
    }
    await options.cache.flush();
  };
  return {
    onTimelineSnapshot(
      agent: AgentHistoryCacheRecord & { id: string },
      snapshot: AgentTimelineFetchResult,
    ) {
      if (disposed) return;
      pending.set(agent.id, { agent, snapshot, generation: generation(agent.id) });
      if (!timer) {
        timer = setTimeout(drain, options.delayMs ?? 1000);
        timer.unref?.();
      }
    },
    onTimelineInvalidated(agentId: string) {
      if (disposed) return;
      generations.set(agentId, generation(agentId) + 1);
      pending.delete(agentId);
      track(options.cache.delete(agentId), "delete");
    },
    flush,
    async dispose() {
      if (disposed) return;
      disposed = true;
      clearInterval(cleanupTimer);
      await flush();
      await options.cache.dispose();
      generations.clear();
    },
  };
}
