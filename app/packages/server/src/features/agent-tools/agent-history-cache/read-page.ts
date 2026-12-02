import { resolveAgentHistoryCacheIdentity, type AgentHistoryCacheRecord } from "./identity.js";
import type { AgentHistoryCache } from "./store.js";

export interface CachedAgentHistoryRead<
  T extends AgentHistoryCacheRecord & { internal?: boolean } = AgentHistoryCacheRecord & {
    internal?: boolean;
  },
> {
  agentId: string;
  cache: Pick<AgentHistoryCache, "read" | "capture">;
  readRecord(agentId: string): Promise<T | null>;
  resolveProjectId(workspaceId: string | null): Promise<string | null>;
  isActive(): boolean;
}

/** The caller retains incoming and outgoing host authorization. */
export async function readCachedAgentHistoryPage<
  T extends AgentHistoryCacheRecord & { internal?: boolean },
>(input: CachedAgentHistoryRead<T>) {
  const captured = input.cache.capture(input.agentId);
  const isCurrent = () => captured() && input.isActive();
  if (!isCurrent()) return null;
  const record = await input.readRecord(input.agentId);
  if (!record || record.internal || !isCurrent()) return null;
  const projectId = await input.resolveProjectId(record.workspaceId ?? null);
  const identity = resolveAgentHistoryCacheIdentity(record, projectId);
  if (!identity || !isCurrent()) return null;
  const cached = await input.cache.read(input.agentId, identity);
  if (!cached || !isCurrent()) return null;
  const latest = await input.readRecord(input.agentId);
  if (!latest || latest.internal || !isCurrent()) return null;
  const latestProjectId = await input.resolveProjectId(latest.workspaceId ?? null);
  const latestIdentity = resolveAgentHistoryCacheIdentity(latest, latestProjectId);
  if (!isCurrent() || JSON.stringify(latestIdentity) !== JSON.stringify(identity)) return null;
  return { ...cached, record: latest, isCurrent };
}
