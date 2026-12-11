import {
  botsMessageRowKey,
  type Dot,
  type DotChat,
  type DotsData,
  type BotsProject,
} from "./model";
import { projectCoordinatorId, standaloneBots } from "./project-board/model";

export type BoardEntry =
  | { kind: "bot"; id: string; dot: Dot; latest: DotChat | null }
  | { kind: "project"; id: string; project: BotsProject; latest: DotChat | null };

export function boardEntryKey(entry: BoardEntry): string {
  return botsMessageRowKey(entry.kind, entry.id);
}

export function boardEntryKeys(entries: readonly BoardEntry[]): string[] {
  return entries.map(boardEntryKey);
}

/** What the new layout's selector changes about the list; the current layout passes none. */
export interface BoardListOptions {
  /** Lists each project's Coordinator as its own row too, with its status, facts and menu. */
  coordinators?: boolean;
  /** Bots hidden from the list on this device. */
  hidden?: ReadonlySet<string>;
  /** Bots pinned to the top of the list on this device. */
  pinned?: ReadonlySet<string>;
}

/**
 * Bots and projects in one list. A saved device order wins; rows it does not name keep the
 * recency order, so new bots and remotely added rows appear without a write.
 */
export function boardEntries(data: DotsData, options: BoardListOptions = {}): BoardEntry[] {
  const { coordinators, hidden, pinned } = options;
  const listed = (coordinators ? data.dots : standaloneBots(data)).filter(
    (dot) => !hidden?.has(dot.id),
  );
  const pinnedFirst = (entries: BoardEntry[]) =>
    pinned?.size
      ? [
          ...entries.filter((entry) => entry.kind === "bot" && pinned.has(entry.id)),
          ...entries.filter((entry) => entry.kind !== "bot" || !pinned.has(entry.id)),
        ]
      : entries;
  const latestByDot = new Map<string, DotChat>();
  for (const chat of data.chats) {
    const current = latestByDot.get(chat.dotId);
    if (!current || chat.createdAt > current.createdAt) latestByDot.set(chat.dotId, chat);
  }
  const latestOf = (dotIds: readonly string[]) => {
    let latest: DotChat | null = null;
    for (const id of dotIds) {
      const chat = latestByDot.get(id);
      if (chat && (!latest || chat.createdAt > latest.createdAt)) latest = chat;
    }
    return latest;
  };
  const entries: BoardEntry[] = [
    ...(data.projects ?? []).map(
      (project): BoardEntry => ({
        kind: "project",
        id: project.id,
        project,
        latest: latestOf([projectCoordinatorId(project.id), ...project.dotIds]),
      }),
    ),
    ...listed.map(
      (dot): BoardEntry => ({
        kind: "bot",
        id: dot.id,
        dot,
        latest: latestByDot.get(dot.id) ?? null,
      }),
    ),
  ];
  const recent = entries
    .map((entry, index) => ({ entry, index }))
    .sort(
      (a, b) =>
        (b.entry.latest?.createdAt ?? 0) - (a.entry.latest?.createdAt ?? 0) || a.index - b.index,
    )
    .map(({ entry }) => entry);
  const saved = data.messageOrder;
  if (!saved?.length) return pinnedFirst(recent);
  const byKey = new Map(recent.map((entry) => [boardEntryKey(entry), entry]));
  const ordered: BoardEntry[] = [];
  for (const key of saved) {
    const entry = byKey.get(key);
    if (!entry) continue;
    ordered.push(entry);
    byKey.delete(key);
  }
  return pinnedFirst([...ordered, ...recent.filter((entry) => byKey.has(boardEntryKey(entry)))]);
}
