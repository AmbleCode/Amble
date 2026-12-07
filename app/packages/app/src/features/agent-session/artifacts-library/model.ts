import type { FetchAgentTimelinePayload } from "@getpaseo/client/internal/daemon-client";
import {
  collectLinkedArtifacts,
  isWorkspaceArtifact,
  projectAgentArtifacts,
  type AgentArtifactItem,
  type AgentArtifactKind,
} from "@/features/agent-session/agent-artifacts/collection/index";
import { hydrateStreamState, type StreamItem } from "@/types/stream";
import type { Artifact, ArtifactKind } from "@getpaseo/protocol/artifacts";
import { normalizeArtifactKey } from "./identity";

export interface ArtifactContext {
  serverId: string;
  serverName: string;
  agentId: string;
  agentTitle: string;
  projectId: string;
  projectName: string;
  workspaceId: string;
  workspaceName: string;
  cwd: string;
  archived: boolean;
}

export interface LibraryArtifact extends ArtifactContext {
  key: string;
  artifact: AgentArtifactItem;
  /** Time of the latest saved reference, not filesystem modification time. */
  mentionedAt: number;
  cursor?: { epoch: string; seq: number };
}

/**
 * An item an agent published into a computer's own store. The store records no project,
 * workspace or conversation, so none is invented here.
 */
export interface PublishedLibraryArtifact {
  key: string;
  serverId: string;
  serverName: string;
  /** Time of the latest change in the store: a new version, archive or restore. */
  mentionedAt: number;
  published: Artifact;
}

/** One row of the list: a saved conversation reference or a published item. */
export type LibraryItem = LibraryArtifact | PublishedLibraryArtifact;

export function isPublishedArtifact(entry: LibraryItem): entry is PublishedLibraryArtifact {
  return "published" in entry;
}

export function publishedLibraryArtifact(
  computer: { serverId: string; serverName: string },
  published: Artifact,
): PublishedLibraryArtifact {
  return {
    key: JSON.stringify([computer.serverId, "published", published.id]),
    serverId: computer.serverId,
    serverName: computer.serverName,
    mentionedAt: Date.parse(published.updatedAt) || 0,
    published,
  };
}

export type ArtifactKindSelection =
  | AgentArtifactKind
  | "all"
  | "published"
  | `published:${ArtifactKind}`;

export const ARTIFACT_TIME_FRAMES = ["last30", "last60", "last90", "all"] as const;
export type ArtifactTimeFrame = (typeof ARTIFACT_TIME_FRAMES)[number];

export function artifactTimeFrameStart(
  timeFrame: ArtifactTimeFrame,
  now = Date.now(),
): number | null {
  if (timeFrame === "all") return null;
  const days = { last30: 30, last60: 60, last90: 90 }[timeFrame];
  return now - days * 24 * 60 * 60 * 1000;
}

export interface ArtifactFilters {
  query: string;
  timeFrame: ArtifactTimeFrame;
  serverId: string;
  projectId: string;
  workspaceId: string;
  kind: ArtifactKindSelection;
  favoritesOnly: boolean;
  /** Archived published items stay hidden unless asked. Saved references are unaffected. */
  showArchived: boolean;
  sort: "latest" | "oldest" | "name";
}

export const DEFAULT_ARTIFACT_FILTERS: ArtifactFilters = {
  query: "",
  timeFrame: "last30",
  serverId: "",
  projectId: "",
  workspaceId: "",
  kind: "all",
  favoritesOnly: false,
  showArchived: false,
  sort: "latest",
};

export function artifactScopeKey(serverId: string, id: string): string {
  return JSON.stringify([serverId, id]);
}

export function artifactKey(context: ArtifactContext, artifact: AgentArtifactItem): string {
  // Names alone collide across computers, worktrees and upload/workspace authorities.
  if (isWorkspaceArtifact(artifact)) {
    return normalizeArtifactKey(
      JSON.stringify([context.serverId, "workspace", artifact.cwd, artifact.path]),
    );
  }
  if (artifact.kind === "screenshot") {
    return JSON.stringify([context.serverId, "screenshot", context.agentId, artifact.id]);
  }
  return normalizeArtifactKey(JSON.stringify([context.serverId, "upload", artifact.path]));
}

export function collectLibraryArtifacts(
  context: ArtifactContext,
  stream: readonly StreamItem[],
): LibraryArtifact[] {
  return stream.flatMap((item) =>
    projectAgentArtifacts(collectLinkedArtifacts([item], context.cwd)).flatMap((bucket) =>
      bucket.items.map(
        (artifact): LibraryArtifact => ({
          ...context,
          key: artifactKey(context, artifact),
          // Inline screenshots are fetched only when selected. The catalog holds no bytes.
          artifact: artifact.kind === "screenshot" ? { ...artifact, dataUri: undefined } : artifact,
          mentionedAt: item.timestamp.getTime(),
          cursor: item.timelineCursor,
        }),
      ),
    ),
  );
}

export function streamFromArtifactPage(page: FetchAgentTimelinePayload): StreamItem[] {
  return hydrateStreamState(
    page.entries.map((entry) => ({
      event: {
        type: "timeline" as const,
        provider: entry.provider,
        item: entry.item,
        ...(entry.turnId ? { turnId: entry.turnId } : {}),
      },
      timestamp: new Date(entry.timestamp),
      timelineCursor: { epoch: page.epoch, seq: entry.seqEnd, anchorSeq: entry.seqStart },
    })),
  );
}

/** Keep every reference attached to its exact canonical row, even for split replies. */
export function collectArtifactPage(
  context: ArtifactContext,
  page: FetchAgentTimelinePayload,
): LibraryArtifact[] {
  return page.entries.flatMap((entry) =>
    collectLibraryArtifacts(context, streamFromArtifactPage({ ...page, entries: [entry] })),
  );
}

export function mergeLibraryArtifacts(
  target: Map<string, LibraryArtifact>,
  incoming: readonly LibraryArtifact[],
): void {
  for (const entry of incoming) {
    const previous = target.get(entry.key);
    if (
      !previous ||
      entry.mentionedAt > previous.mentionedAt ||
      (entry.mentionedAt === previous.mentionedAt &&
        entry.agentId === previous.agentId &&
        entry.cursor?.epoch === previous.cursor?.epoch &&
        (entry.cursor?.seq ?? -1) > (previous.cursor?.seq ?? -1))
    )
      target.set(entry.key, entry);
  }
}

function artifactTitle(entry: LibraryItem): string {
  return isPublishedArtifact(entry) ? entry.published.title : entry.artifact.label;
}

function matchesKind(entry: LibraryItem, kind: ArtifactKindSelection): boolean {
  if (kind === "all") return true;
  if (!isPublishedArtifact(entry)) return entry.artifact.kind === kind;
  return kind === "published" || kind === `published:${entry.published.kind}`;
}

function matchesScope(entry: LibraryItem, filters: ArtifactFilters): boolean {
  if (filters.serverId && entry.serverId !== filters.serverId) return false;
  // A published item has no project or workspace, so it cannot match a chosen one.
  if (isPublishedArtifact(entry)) return !filters.projectId && !filters.workspaceId;
  if (filters.projectId && artifactScopeKey(entry.serverId, entry.projectId) !== filters.projectId)
    return false;
  return (
    !filters.workspaceId ||
    artifactScopeKey(entry.serverId, entry.workspaceId) === filters.workspaceId
  );
}

function searchableText(entry: LibraryItem): string {
  const parts = isPublishedArtifact(entry)
    ? [entry.published.title, entry.serverName]
    : [
        entry.artifact.label,
        entry.projectName,
        entry.workspaceName,
        entry.agentTitle,
        entry.serverName,
        entry.artifact.kind === "screenshot" ? "" : entry.artifact.path,
      ];
  return parts.join(" ").toLocaleLowerCase();
}

export function filterLibraryArtifacts<T extends LibraryItem>(
  entries: readonly T[],
  filters: ArtifactFilters,
  favorites: readonly string[],
  now = Date.now(),
): T[] {
  const since = artifactTimeFrameStart(filters.timeFrame, now);
  const favoriteKeys = new Set(favorites.map(normalizeArtifactKey));
  const words = filters.query.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);
  return entries
    .filter((entry) => {
      if (since !== null && !(entry.mentionedAt >= since)) return false;
      if (!filters.showArchived && isPublishedArtifact(entry) && entry.published.archivedAt)
        return false;
      if (!matchesScope(entry, filters) || !matchesKind(entry, filters.kind)) return false;
      if (filters.favoritesOnly && !favoriteKeys.has(entry.key)) return false;
      const searchable = searchableText(entry);
      return words.every((word) => searchable.includes(word));
    })
    .sort((a, b) => {
      const order =
        filters.sort === "name"
          ? artifactTitle(a).localeCompare(artifactTitle(b), undefined, {
              numeric: true,
              sensitivity: "base",
            })
          : (filters.sort === "oldest" ? 1 : -1) * (a.mentionedAt - b.mentionedAt);
      return order || a.key.localeCompare(b.key);
    });
}

/**
 * Published items that only the time frame, or only a project or workspace choice, keeps
 * out of the list. The page says so instead of letting them disappear.
 */
export function publishedHiddenCounts(
  entries: readonly LibraryItem[],
  filters: ArtifactFilters,
  favorites: readonly string[],
  now = Date.now(),
): { outsideTimeFrame: number; unlinked: number } {
  const published = entries.filter(isPublishedArtifact);
  const count = (patch: Partial<ArtifactFilters>) =>
    filterLibraryArtifacts(published, { ...filters, ...patch }, favorites, now).length;
  const shown = count({});
  const scoped = Boolean(filters.projectId || filters.workspaceId);
  return {
    outsideTimeFrame: count({ timeFrame: "all" }) - shown,
    unlinked: scoped ? count({ projectId: "", workspaceId: "" }) : 0,
  };
}

/** Keep visible results in place while more history arrives; withdrawn keys stay withdrawn. */
export function retainArtifactOrder<T extends { key: string }>(
  entries: readonly T[],
  previous: readonly T[],
  limit = Infinity,
): T[] {
  const available = new Map(entries.map((entry) => [entry.key, entry]));
  const retained = previous.filter((entry) => available.delete(entry.key));
  return [...retained, ...available.values()].slice(0, limit);
}
