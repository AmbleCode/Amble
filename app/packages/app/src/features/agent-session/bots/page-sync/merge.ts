import type { SongPage } from "@getpaseo/protocol/song-pages";
import type { Page } from "../model";

const equal = (
  a: Pick<Page, "title" | "content" | "parentId">,
  b: Pick<Page, "title" | "content" | "parentId">,
) => a.title === b.title && a.content === b.content && a.parentId === b.parentId;
export function classifyHostPage(
  local: Page | undefined,
  remote: SongPage,
  scope: { spaceId: string; serverId: string; hostSpaceId: string },
): "replace" | "unchanged" | "stale" | "conflict" {
  if (!local) return "replace";
  const base = local.sharedBase;
  if (
    local.spaceId !== scope.spaceId ||
    !base ||
    base.serverId !== scope.serverId ||
    base.spaceId !== scope.hostSpaceId
  )
    return "conflict";
  if (remote.revision < base.revision) return "stale";
  if (remote.revision === base.revision) return equal(remote, base) ? "unchanged" : "conflict";
  if (!equal(local, base) || local.pendingShare || local.pendingDelete) return "conflict";
  return "replace";
}

/** Host revisions are immutable. An unchanged known revision needs metadata, not another full-content transfer. */
export function reuseHostPageRevision(
  local: Page | undefined,
  metadata: Omit<SongPage, "content">,
  scope: { spaceId: string; serverId: string; hostSpaceId: string },
): SongPage | null {
  const base = local?.sharedBase;
  if (
    !local ||
    local.spaceId !== scope.spaceId ||
    !base ||
    base.serverId !== scope.serverId ||
    base.spaceId !== scope.hostSpaceId ||
    metadata.revision > base.revision
  )
    return null;
  return { ...metadata, content: base.content };
}
