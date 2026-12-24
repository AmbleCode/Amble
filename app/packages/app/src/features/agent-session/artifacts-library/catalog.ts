import type {
  DaemonClient,
  FetchAgentTimelineCursor,
} from "@getpaseo/client/internal/daemon-client";
import {
  collectArtifactPage,
  artifactTimeFrameStart,
  mergeLibraryArtifacts,
  type ArtifactContext,
  type ArtifactTimeFrame,
  type LibraryArtifact,
} from "./model";
import type { ArtifactCatalogPersistence } from "./persistent-cache";

export interface ArtifactHost {
  serverId: string;
  serverName: string;
  client: Pick<DaemonClient, "fetchAgentHistory" | "fetchAgentTimeline"> | null;
  /** A client may remain resident while its transport is disconnected. */
  connected?: boolean;
  denied?: boolean;
}

export interface CatalogHostState {
  serverId: string;
  serverName: string;
  status: "loading" | "ready" | "partial" | "error" | "offline";
  conversations: number;
}

export interface CatalogSnapshot {
  entries: LibraryArtifact[];
  hosts: CatalogHostState[];
  /** Reference budget for this visit; cached metadata may contain older items. */
  limit?: number;
  hasMore?: boolean;
}

export const ARTIFACT_BATCH_SIZE = 25;
// Histories with sparse/no references must also stop without reading everything.
const MAX_BATCH_STEPS = ARTIFACT_BATCH_SIZE;

interface CachedHost {
  client: ArtifactHost["client"];
  entries: LibraryArtifact[];
  status: "ready" | "partial" | "error" | "offline";
  conversations: number;
}

/** Session metadata only: never file bytes, tokens or persisted transcript content. */
export function createArtifactCatalogCache() {
  return new Map<string, CachedHost>();
}

const canSearch = (host: ArtifactHost) =>
  Boolean(host.client && (host.connected ?? true) && !host.denied);

function conversationOutsideTimeFrame(updated: string, since: number | null): boolean {
  const updatedAt = Date.parse(updated);
  // Unknown dates must still be searched; directory metadata remains cheap.
  return since !== null && Number.isFinite(updatedAt) && updatedAt < since;
}

function hostStatus(
  host: ArtifactHost,
  saved: CachedHost,
  loading: Set<string>,
): CatalogHostState["status"] {
  if (host.denied) return "error";
  if (!canSearch(host)) return "offline";
  if (loading.has(host.serverId)) return "loading";
  return saved.status;
}

function conversationContext(
  host: ArtifactHost,
  { agent, project }: Awaited<ReturnType<DaemonClient["fetchAgentHistory"]>>["entries"][number],
): ArtifactContext {
  return {
    serverId: host.serverId,
    serverName: host.serverName,
    agentId: agent.id,
    agentTitle: agent.title ?? "",
    // A chat outside any project stays unlinked, like a published artifact.
    projectId: project?.projectKey ?? "",
    projectName: project?.projectName ?? "",
    workspaceId: agent.workspaceId ?? agent.cwd,
    workspaceName: project?.workspaceName ?? agent.cwd.split(/[\\/]/).findLast(Boolean) ?? "",
    cwd: agent.cwd,
    archived: Boolean(agent.archivedAt),
  };
}

class IncompleteArtifactHistory extends Error {}

function retryableReadFailure(error: unknown): boolean {
  return (
    error instanceof Error &&
    "code" in error &&
    (error.code === "DAEMON_REQUEST_TIMEOUT" ||
      error.code === "DAEMON_CONNECTION_LOST" ||
      error.code === "invalid_response")
  );
}

function unavailableConversation(error: unknown, agentId: string): boolean {
  if (error instanceof IncompleteArtifactHistory) return true;
  if (!(error instanceof Error)) return false;
  if (retryableReadFailure(error) && "code" in error && error.code !== "DAEMON_CONNECTION_LOST")
    return true;
  // Only these host history failures permit keeping previously authorized metadata.
  // Authentication, permission refusals and unrecognized failures remain fail closed.
  return (
    error.message.startsWith(`Agent ${agentId} references unavailable provider '`) ||
    error.message === `Agent ${agentId} has no persisted history`
  );
}

function reconcileReadFailure(
  saved: CachedHost,
  entries: Map<string, LibraryArtifact>,
  error: unknown,
) {
  if (!retryableReadFailure(error)) {
    entries.clear();
    saved.entries = [];
    saved.status = "error";
    return;
  }
  const retained = new Map(saved.entries.map((entry) => [entry.key, entry]));
  mergeLibraryArtifacts(retained, [...entries.values()]);
  saved.entries = [...retained.values()];
  saved.status = "partial";
}

async function* scanConversation(
  context: ArtifactContext,
  client: NonNullable<ArtifactHost["client"]>,
  current: () => boolean,
  receive: (entries: LibraryArtifact[]) => void,
  since: number | null,
): AsyncGenerator<void> {
  let before: FetchAgentTimelineCursor | undefined;
  const seenPages = new Set<string>();
  do {
    if (!current()) return;
    const timeline = await client.fetchAgentTimeline(context.agentId, {
      direction: before ? "before" : "tail",
      projection: "canonical",
      limit: 100,
      ...(before ? { cursor: before } : {}),
    });
    if (!current()) return;
    if (timeline.error) throw new Error(timeline.error);
    // An epoch change/gap means this pass cannot claim to cover the saved history.
    if (timeline.staleCursor || timeline.gap || (before && before.epoch !== timeline.epoch))
      throw new IncompleteArtifactHistory("ARTIFACT_HISTORY_CHANGED");
    receive(
      collectArtifactPage(context, timeline).filter(
        (entry) => since === null || entry.mentionedAt >= since,
      ),
    );
    // Canonical cursor order is not a timestamp-order contract. Recent conversations
    // may contain replayed history, so an old row cannot end their pagination.
    if (!timeline.hasOlder) break;
    const next = timeline.startCursor;
    const key = JSON.stringify(next);
    if (!next || seenPages.has(key)) throw new IncompleteArtifactHistory("ARTIFACT_HISTORY_CURSOR");
    seenPages.add(key);
    before = next;
    yield;
  } while (current());
}

async function* scanSavedConversation(
  context: ArtifactContext,
  client: NonNullable<ArtifactHost["client"]>,
  current: () => boolean,
  receive: (entries: LibraryArtifact[]) => void,
  cached: LibraryArtifact[],
  since: number | null,
): AsyncGenerator<void, boolean> {
  try {
    yield* scanConversation(context, client, current, receive, since);
    return true;
  } catch (error) {
    if (!current()) return false;
    if (!unavailableConversation(error, context.agentId)) throw error;
    receive(
      cached.filter(
        (reference) =>
          reference.agentId === context.agentId &&
          (since === null || reference.mentionedAt >= since),
      ),
    );
    return false;
  }
}

function nextDirectoryCursor(next: string | null, visited: Set<string>): string {
  if (!next || visited.has(next)) throw new Error("ARTIFACT_DIRECTORY_CURSOR");
  visited.add(next);
  return next;
}

function restoreAuthorizedReferences(
  saved: CachedHost,
  persisted: readonly LibraryArtifact[],
  contexts: readonly ArtifactContext[],
  discovered: Map<string, LibraryArtifact>,
): boolean {
  if (!persisted.length) return false;
  const restored = new Map(saved.entries.map((entry) => [entry.key, entry]));
  for (const context of contexts) {
    for (const reference of persisted) {
      if (
        reference.agentId !== context.agentId ||
        reference.cwd !== context.cwd ||
        reference.projectId !== context.projectId ||
        reference.workspaceId !== context.workspaceId
      )
        continue;
      mergeLibraryArtifacts(restored, [{ ...reference, ...context }]);
    }
  }
  if (restored.size <= saved.entries.length) return false;
  mergeLibraryArtifacts(restored, [...discovered.values()]);
  saved.entries = [...restored.values()];
  return true;
}

function reconcileCompletedScan(
  saved: CachedHost,
  entries: Map<string, LibraryArtifact>,
  since: number | null,
  incomplete: boolean,
) {
  // A bounded search cannot prove that older cached references disappeared.
  const retained = new Map(
    saved.entries
      .filter((entry) => since !== null && entry.mentionedAt < since)
      .map((entry) => [entry.key, entry]),
  );
  mergeLibraryArtifacts(retained, [...entries.values()]);
  saved.entries = [...retained.values()];
  saved.status = incomplete ? "partial" : "ready";
}

/** Paged, read-only history scan. Never subscribes to or acknowledges a conversation. */
export function createArtifactCatalog(
  initialHosts: readonly ArtifactHost[],
  cache = createArtifactCatalogCache(),
  options: {
    timeFrame?: ArtifactTimeFrame;
    now?: () => number;
    persistence?: ArtifactCatalogPersistence;
  } = {},
) {
  const persistence = options.persistence;
  const readPersistedHost = (host: ArtifactHost, saved: CachedHost) => {
    if (!persistence || saved.entries.length) return null;
    return persistence.readHost(host.serverId);
  };
  const persistHost = (host: ArtifactHost, saved: CachedHost) => {
    if (!persistence) return;
    if (saved.status === "error") persistence.removeHost(host.serverId);
    else persistence.writeHost(host.serverId, saved.entries);
  };
  const now = options.now ?? Date.now;
  let timeFrame = options.timeFrame ?? "all";
  let since = artifactTimeFrameStart(timeFrame, now());
  let hosts: readonly ArtifactHost[] = [];
  let revision = 0;
  let limit = ARTIFACT_BATCH_SIZE;
  let disposed = false;
  let snapshot: CatalogSnapshot = { entries: [], hosts: [] };
  const loading = new Set<string>();
  // Cold discoveries remain incomplete until a scan finishes or its visit retires.
  const discoveries = new Map<string, Map<string, LibraryArtifact>>();
  // Each visible page gets one reconciliation pass, independently of cached data.
  const attempted = new Set<string>();
  const scans = new Map<string, AsyncGenerator<void>>();
  const scannedEntries = new Map<string, Map<string, LibraryArtifact>>();
  let pending: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  const publish = (next: CatalogSnapshot) => {
    snapshot = next;
    listeners.forEach((listener) => listener());
  };

  const publishState = (entries = snapshot.entries) => {
    publish({
      entries,
      limit,
      hasMore:
        entries.length > limit ||
        hosts.some(
          (host) => canSearch(host) && (scans.has(host.serverId) || !attempted.has(host.serverId)),
        ),
      hosts: hosts.map((host) => {
        const saved = cache.get(host.serverId)!;
        return {
          serverId: host.serverId,
          serverName: host.serverName,
          status: hostStatus(host, saved, loading),
          conversations: saved.conversations,
        };
      }),
    });
  };
  const collected = () =>
    hosts
      .flatMap((host) => {
        const partial = discoveries.get(host.serverId);
        return partial ? [...partial.values()] : cache.get(host.serverId)!.entries;
      })
      .filter((entry) => since === null || entry.mentionedAt >= since);
  const publishEntries = () => {
    const entries = collected();
    publishState(
      entries.length === snapshot.entries.length &&
        entries.every((entry, index) => entry === snapshot.entries[index])
        ? snapshot.entries
        : entries,
    );
  };
  const retainDiscoveries = (host: ArtifactHost) => {
    const partial = discoveries.get(host.serverId);
    const saved = cache.get(host.serverId);
    if (!partial?.size || !saved || saved.client !== host.client || host.denied) return;
    const retained = new Map(saved.entries.map((entry) => [entry.key, entry]));
    mergeLibraryArtifacts(retained, [...partial.values()]);
    saved.entries = [...retained.values()];
    saved.status = "partial";
    persistHost(host, saved);
  };
  function updateHosts(next: readonly ArtifactHost[]) {
    disposed = false;
    persistence?.retainHosts(next.map((host) => host.serverId));
    for (const serverId of cache.keys()) {
      if (!next.some((host) => host.serverId === serverId)) {
        cache.delete(serverId);
        scans.delete(serverId);
        scannedEntries.delete(serverId);
        discoveries.delete(serverId);
        persistence?.removeHost(serverId);
      }
    }
    for (const host of next) {
      let saved = cache.get(host.serverId);
      if (!saved) {
        saved = {
          client: host.client,
          entries: [],
          status: "offline",
          conversations: 0,
        };
        cache.set(host.serverId, saved);
      }
      // A replacement client is a new authority lifetime. Retire old metadata,
      // but never turn reconnect churn into another automatic history scan.
      if (host.denied || (host.client && saved.client && host.client !== saved.client)) {
        scans.delete(host.serverId);
        scannedEntries.delete(host.serverId);
        discoveries.delete(host.serverId);
        saved.entries = [];
        saved.status = host.denied ? "error" : "offline";
        saved.conversations = 0;
        loading.delete(host.serverId);
        persistence?.removeHost(host.serverId);
      }
      if (host.client) saved.client = host.client;
      if (host.denied) attempted.add(host.serverId);
    }
    hosts = next;
    for (const host of hosts) {
      if (!canSearch(host)) {
        retainDiscoveries(host);
        discoveries.delete(host.serverId);
        scans.delete(host.serverId);
        scannedEntries.delete(host.serverId);
      }
    }
    publishEntries();
  }

  async function run(force: boolean, resume = false): Promise<void> {
    if (force) {
      for (const host of hosts) retainDiscoveries(host);
      revision += 1;
      since = artifactTimeFrameStart(timeFrame, now());
      limit = ARTIFACT_BATCH_SIZE;
      scans.clear();
      scannedEntries.clear();
      discoveries.clear();
      loading.clear();
      attempted.clear();
    }
    const searchSince = since;
    const request = revision;
    const current = () => !disposed && request === revision;
    const queue = hosts.filter(
      (host) => canSearch(host) && (force || !attempted.has(host.serverId)),
    );
    for (const host of queue) {
      const saved = cache.get(host.serverId)!;
      attempted.add(host.serverId);
      saved.conversations = 0;
      scans.set(host.serverId, scanHost(host));
    }
    const active = new Set(resume ? scans.keys() : queue.map((host) => host.serverId));
    for (const host of hosts) {
      if (active.has(host.serverId) && canSearch(host)) loading.add(host.serverId);
    }
    publishEntries();

    async function* scanHost(host: ArtifactHost): AsyncGenerator<void> {
      const { client } = host;
      if (!client) return;
      const saved = cache.get(host.serverId);
      if (!saved || saved.client !== client) return;
      const entries = new Map<string, LibraryArtifact>();
      scannedEntries.set(host.serverId, entries);
      let cold = saved.entries.length === 0;
      if (cold) discoveries.set(host.serverId, entries);
      const accepted = () =>
        current() &&
        loading.has(host.serverId) &&
        cache.get(host.serverId) === saved &&
        saved.client === client &&
        hosts.some((next) => next.serverId === host.serverId && canSearch(next));
      const update = () => {
        if (accepted()) publishState();
      };
      const restorePage = async (
        page: Awaited<ReturnType<NonNullable<ArtifactHost["client"]>["fetchAgentHistory"]>>,
        hydration: Promise<readonly LibraryArtifact[]> | null,
      ) => {
        const persisted = hydration ? await hydration : [];
        if (!accepted()) return false;
        if (
          restoreAuthorizedReferences(
            saved,
            persisted,
            page.entries.map((entry) => conversationContext(host, entry)),
            entries,
          )
        ) {
          cold = false;
          discoveries.delete(host.serverId);
          publishEntries();
        }
        return true;
      };
      try {
        const hydration = readPersistedHost(host, saved);
        let cursor: string | undefined;
        const visited = new Set<string>();
        let conversations = 0;
        let incomplete = false;
        do {
          if (!accepted()) return;
          const page = await client.fetchAgentHistory({
            filter: { includeArchived: true },
            sort: [{ key: "updated_at", direction: "desc" }],
            page: { limit: 50, ...(cursor ? { cursor } : {}) },
          });
          // A fresh session may reuse metadata only for currently authorized history.
          // Match the saved workspace/project as well as the conversation identity.
          if (!(await restorePage(page, hydration))) return;
          for (const [index, entry] of page.entries.entries()) {
            if (!accepted()) return;
            if (conversationOutsideTimeFrame(entry.agent.updatedAt, searchSince)) continue;
            const context = conversationContext(host, entry);
            const complete = yield* scanSavedConversation(
              context,
              client,
              accepted,
              (pageEntries) => {
                mergeLibraryArtifacts(entries, pageEntries);
                if (cold && accepted()) publishEntries();
              },
              saved.entries,
              searchSince,
            );
            if (!complete) incomplete = true;
            if (!accepted()) return;
            saved.conversations = ++conversations;
            update();
            if (index < page.entries.length - 1) yield;
          }
          if (!page.pageInfo.hasMore) break;
          cursor = nextDirectoryCursor(page.pageInfo.nextCursor, visited);
          yield;
        } while (accepted());
        if (!accepted()) return;
        reconcileCompletedScan(saved, entries, searchSince, incomplete);
        persistHost(host, saved);
        discoveries.delete(host.serverId);
        publishEntries();
      } catch (error) {
        if (!accepted()) return;
        // Interrupted reads cannot prove that references disappeared. Refusal or an
        // unrecognized failure still retires all of this computer's metadata.
        reconcileReadFailure(saved, entries, error);
        persistHost(host, saved);
        discoveries.delete(host.serverId);
        publishEntries();
      } finally {
        if (current()) {
          loading.delete(host.serverId);
          publishState();
        }
      }
    }

    // Each iterator retains its exact directory/conversation/timeline position.
    // Advance at most two hosts concurrently. Initial discovery stops at its
    // reference/work budget; explicit Find more completes the remaining history.
    const foundCount = () =>
      [...scannedEntries.values()].reduce((count, entries) => count + entries.size, 0);
    let steps = 0;
    const maxSteps = limit === Infinity ? Infinity : MAX_BATCH_STEPS;
    while (current() && steps < maxSteps && foundCount() < limit) {
      const batch = [...scans.entries()]
        .filter(([serverId]) => active.has(serverId))
        .slice(0, Math.min(2, maxSteps - steps));
      if (!batch.length) break;
      steps += batch.length;
      await Promise.all(
        batch.map(async ([serverId, scan]) => {
          const result = await scan.next();
          if (current() && scans.get(serverId) === scan) {
            scans.delete(serverId);
            if (!result.done) scans.set(serverId, scan);
          }
        }),
      );
    }
    if (current()) {
      for (const host of hosts) {
        if (!active.has(host.serverId) || !scans.has(host.serverId)) continue;
        const saved = cache.get(host.serverId)!;
        const retained = new Map(saved.entries.map((entry) => [entry.key, entry]));
        mergeLibraryArtifacts(retained, [...(scannedEntries.get(host.serverId)?.values() ?? [])]);
        saved.entries = [...retained.values()];
        saved.status = "partial";
        persistHost(host, saved);
      }
      loading.clear();
      publishEntries();
    }
  }

  updateHosts(initialHosts);
  const load = (): Promise<void> => {
    if (disposed) return Promise.resolve();
    if (pending) {
      const visit = revision;
      return pending.then(() => (visit === revision && !disposed ? load() : undefined));
    }
    if (!hosts.some((host) => canSearch(host) && !attempted.has(host.serverId)))
      return Promise.resolve();
    const operation = run(false).finally(() => {
      if (pending === operation) pending = null;
    });
    pending = operation;
    return operation;
  };

  return {
    getSnapshot: () => snapshot,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    updateHosts,
    setTimeFrame: (next: ArtifactTimeFrame) => {
      if (next === timeFrame) return;
      for (const host of hosts) retainDiscoveries(host);
      revision += 1;
      pending = null;
      discoveries.clear();
      loading.clear();
      attempted.clear();
      scans.clear();
      scannedEntries.clear();
      limit = ARTIFACT_BATCH_SIZE;
      timeFrame = next;
      since = artifactTimeFrameStart(next, now());
      publishEntries();
    },
    load,
    findMore: () => {
      if (disposed || pending) return pending ?? Promise.resolve();
      limit = Infinity;
      const operation = run(false, true).finally(() => {
        if (pending === operation) pending = null;
      });
      pending = operation;
      return operation;
    },
    refresh: () => {
      if (disposed) return Promise.resolve();
      const operation = run(true).finally(() => {
        if (pending === operation) pending = null;
      });
      pending = operation;
      return operation;
    },
    dispose: () => {
      for (const host of hosts) retainDiscoveries(host);
      disposed = true;
      revision += 1;
      pending = null;
      discoveries.clear();
      attempted.clear();
      scans.clear();
      scannedEntries.clear();
      loading.clear();
      listeners.clear();
      snapshot = { entries: [], hosts: [] };
    },
  };
}
