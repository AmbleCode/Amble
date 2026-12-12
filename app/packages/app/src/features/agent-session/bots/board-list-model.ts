import {
  botsMessageRowKey,
  type Dot,
  type DotChat,
  type DotsData,
  type BotsProject,
} from "./model";
import { projectCoordinatorId, standaloneBots } from "./project-board/model";

export type BoardEntry =
  | {
      kind: "bot";
      id: string;
      dot: Dot;
      latest: DotChat | null;
      /** Set when the row is listed as a member under this project's row. */
      under?: string;
      /** The Bot is already listed under an earlier project, so this row is a second listing. */
      repeat?: boolean;
    }
  | { kind: "project"; id: string; project: BotsProject; latest: DotChat | null };

export function boardEntryKey(entry: BoardEntry): string {
  if (entry.kind === "bot" && entry.under) return `member:${entry.under}:${entry.id}`;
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
  /** Lists each project's Bots as rows under the project's row. */
  team?: boolean;
}

/** The keys a saved device order may hold: member rows follow their project and are not saved. */
export function savedBoardEntries(entries: readonly BoardEntry[]): BoardEntry[] {
  return entries.filter((entry) => !(entry.kind === "bot" && entry.under));
}

function withTeams(
  entries: readonly BoardEntry[],
  data: DotsData,
  pinned: ReadonlySet<string> | undefined,
  hidden: ReadonlySet<string> | undefined,
): BoardEntry[] {
  const listed = new Map<string, Extract<BoardEntry, { kind: "bot" }>>();
  for (const entry of entries) if (entry.kind === "bot") listed.set(entry.id, entry);
  const placed = new Set<string>();
  const members = (project: BotsProject) =>
    project.dotIds.flatMap((id) => {
      const entry = listed.get(id);
      if (!entry || pinned?.has(id) || hidden?.has(id)) return [];
      return [{ ...entry, under: project.id, repeat: placed.has(id) }];
    });
  const rows: BoardEntry[] = [];
  const inProject = new Set((data.projects ?? []).flatMap((project) => project.dotIds));
  for (const entry of entries) {
    if (entry.kind === "bot") {
      if (!inProject.has(entry.id) || pinned?.has(entry.id)) rows.push(entry);
      continue;
    }
    rows.push(entry);
    for (const member of members(entry.project)) {
      rows.push(member);
      placed.add(member.id);
    }
  }
  return rows;
}

/**
 * Bots and projects in one list. A saved device order wins; rows it does not name keep the
 * recency order, so new bots and remotely added rows appear without a write.
 */
export function boardEntries(data: DotsData, options: BoardListOptions = {}): BoardEntry[] {
  const ordered = orderedEntries(data, options);
  return options.team ? withTeams(ordered, data, options.pinned, options.hidden) : ordered;
}

function orderedEntries(data: DotsData, options: BoardListOptions): BoardEntry[] {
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
