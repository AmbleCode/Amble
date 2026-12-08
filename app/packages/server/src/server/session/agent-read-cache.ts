import type { AgentManager, ManagedAgent } from "../agent/agent-manager.js";
import type { AgentSessionConfig, AgentSlashCommand } from "../agent/agent-sdk-types.js";
import type { AgentStorage, StoredAgentRecord } from "../agent/agent-storage.js";
import { isStoredAgentProviderAvailable } from "../persistence-hooks.js";
import { ReadCache } from "./read-cache.js";

/** A stored agent's last reported commands and subagents answer reads for this long. */
export const KNOWN_AGENT_READ_MAX_AGE_MS = 10 * 60_000;
/** Draft command lists are shared across repeated lookups for this long. */
export const DRAFT_COMMANDS_CACHE_TTL_MS = 60_000;

/**
 * Last known answers for read requests about an agent that is not loaded, so asking for them
 * does not resume the agent's provider session (provider launch, readiness wait) just to read
 * a list.
 *
 * One cache serves the whole daemon per owner object (the agent manager). That is safe because
 * these reads are authorized by request type before dispatch, identically for every caller,
 * and the answers carry no caller-specific data. An entry is usable only for the fingerprint
 * (provider and working directory) it was recorded under, only while fresh, and callers must
 * still check the stored record (exists, not archived, provider registered) before using it.
 */
export class AgentReadCache<V> {
  private readonly entries = new Map<string, { fingerprint: string; at: number; value: V }>();

  constructor(
    private readonly maxAgeMs: number,
    private readonly maxEntries = 500,
    private readonly now: () => number = Date.now,
  ) {}

  get(agentId: string, fingerprint: string): V | undefined {
    const entry = this.entries.get(agentId);
    if (!entry) return undefined;
    if (entry.fingerprint !== fingerprint || this.now() - entry.at >= this.maxAgeMs) {
      this.entries.delete(agentId);
      return undefined;
    }
    return entry.value;
  }

  set(agentId: string, fingerprint: string, value: V): void {
    this.entries.delete(agentId);
    this.entries.set(agentId, { fingerprint, at: this.now(), value });
    while (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  delete(agentId: string): void {
    this.entries.delete(agentId);
  }
}

export function agentReadFingerprint(agent: { provider: string; cwd: string }): string {
  return JSON.stringify([agent.provider, agent.cwd]);
}

const shared = new WeakMap<object, Map<string, AgentReadCache<never>>>();

/** The daemon-wide cache named `name` for this owner, created on first use. */
export function sharedAgentReadCache<V>(
  owner: object,
  name: string,
  maxAgeMs: number,
): AgentReadCache<V> {
  let byName = shared.get(owner);
  if (!byName) {
    byName = new Map();
    shared.set(owner, byName);
  }
  let cache = byName.get(name);
  if (!cache) {
    cache = new AgentReadCache<never>(maxAgeMs);
    byName.set(name, cache);
  }
  return cache as unknown as AgentReadCache<V>;
}

type Subagents = Awaited<ReturnType<AgentManager["listProviderSubagents"]>>;

const draftCaches = new WeakMap<object, ReadCache<AgentSlashCommand[]>>();

/** Daemon config object: replaced on every change, so a cached read never outlives a change. */
function configToken(store: { get(): unknown } | undefined): unknown {
  try {
    return store?.get();
  } catch {
    return {};
  }
}

/**
 * Draft command lists (typing in a new chat) share one provider probe and listing for a minute.
 * Failures are never stored, so a provider that becomes available is seen at once.
 */
export function readDraftCommands(
  agentManager: Pick<AgentManager, "listDraftCommands">,
  configStore: { get(): unknown } | undefined,
  config: AgentSessionConfig,
): Promise<AgentSlashCommand[]> {
  let cache = draftCaches.get(agentManager);
  if (!cache) {
    cache = new ReadCache<AgentSlashCommand[]>(DRAFT_COMMANDS_CACHE_TTL_MS);
    draftCaches.set(agentManager, cache);
  }
  return cache.read(
    JSON.stringify([
      config.provider,
      config.cwd,
      config.modeId ?? null,
      config.model ?? null,
      config.thinkingOptionId ?? null,
    ]),
    configToken(configStore),
    () => agentManager.listDraftCommands(config),
  );
}

function providerRegistered(
  agentManager: Pick<AgentManager, "getRegisteredProviderIds">,
  stored: StoredAgentRecord,
): boolean {
  try {
    return isStoredAgentProviderAvailable(stored, agentManager.getRegisteredProviderIds());
  } catch {
    return false;
  }
}

function liveFingerprint(agent: Partial<ManagedAgent>): string | undefined {
  const cwd = agent.config?.cwd;
  if (typeof agent.provider !== "string" || typeof cwd !== "string") return undefined;
  if (agent.config?.remoteInference) return undefined;
  return agentReadFingerprint({ provider: agent.provider, cwd });
}

/** Records what a loaded agent's session reported so an unloaded agent can be answered later. */
export function rememberAgentCommands(
  owner: object,
  agent: Partial<ManagedAgent>,
  commands: AgentSlashCommand[],
): void {
  const fingerprint = liveFingerprint(agent);
  if (!fingerprint || typeof agent.id !== "string") return;
  sharedAgentReadCache<AgentSlashCommand[]>(
    owner,
    "list-commands",
    KNOWN_AGENT_READ_MAX_AGE_MS,
  ).set(agent.id, fingerprint, commands);
}

/**
 * The commands a stored, unloaded agent's session last reported, or undefined when none is
 * known. Withheld when the provider is no longer registered, so the resume path still reports
 * that error, and for remote-inference agents.
 */
export function knownStoredCommands(
  agentManager: Pick<AgentManager, "getRegisteredProviderIds">,
  stored: StoredAgentRecord,
): AgentSlashCommand[] | undefined {
  if (stored.config?.remoteInference) return undefined;
  if (!providerRegistered(agentManager, stored)) return undefined;
  return sharedAgentReadCache<AgentSlashCommand[]>(
    agentManager,
    "list-commands",
    KNOWN_AGENT_READ_MAX_AGE_MS,
  ).get(stored.id, agentReadFingerprint(stored));
}

/**
 * Remembers a parent's subagents only when none is still running: a running child can finish
 * after the parent unloads, so a remembered running state could never be trusted again.
 */
export function rememberProviderSubagents(
  agentManager: Pick<AgentManager, "getAgent">,
  parentAgentId: string,
  subagents: Subagents,
): void {
  const parent = agentManager.getAgent(parentAgentId);
  const cache = sharedAgentReadCache<Subagents>(
    agentManager,
    "provider-subagents",
    KNOWN_AGENT_READ_MAX_AGE_MS,
  );
  const fingerprint = parent ? liveFingerprint(parent) : undefined;
  if (!fingerprint || subagents.some((subagent) => subagent.status === "running")) {
    cache.delete(parentAgentId);
    return;
  }
  cache.set(parentAgentId, fingerprint, subagents);
}

/** The remembered list for an unloaded, unarchived, still-registered parent; otherwise undefined. */
export async function knownStoredProviderSubagents(
  agentManager: Pick<AgentManager, "getAgent" | "getRegisteredProviderIds">,
  agentStorage: Pick<AgentStorage, "get">,
  parentAgentId: string,
): Promise<Subagents | undefined> {
  if (agentManager.getAgent(parentAgentId)) return undefined;
  const stored = await agentStorage.get(parentAgentId);
  if (!stored || stored.archivedAt || stored.config?.remoteInference) return undefined;
  if (!providerRegistered(agentManager, stored)) return undefined;
  // Loading may have started during the read above; a loaded parent is answered live.
  if (agentManager.getAgent(parentAgentId)) return undefined;
  return sharedAgentReadCache<Subagents>(
    agentManager,
    "provider-subagents",
    KNOWN_AGENT_READ_MAX_AGE_MS,
  ).get(parentAgentId, agentReadFingerprint(stored));
}
