import equal from "fast-deep-equal/es6";
import type { SongBotDocument } from "@getpaseo/protocol/song-bots";
import { settleDotsData, type DotsData } from "../model";
import { homeOf, type Owns } from "./ownership";

export const emptyHostDocument = (): SongBotDocument => ({
  version: 1,
  bots: [],
  spaces: [],
  projects: [],
  chats: [],
});
/**
 * Fields that live on this device only. The computer's document is strict and has no place for them, so
 * they never travel: they are removed from what is compared and sent, and put back on whatever the
 * computer's rows are merged into.
 */
const DEVICE_LOCAL_BOT_KEYS = ["readAloud", "voice"] as const;
const DEVICE_LOCAL_CHAT_KEYS = ["archivedAt"] as const;

function withoutKeys<T extends object>(row: T, keys: readonly string[]): T {
  if (!keys.some((key) => key in row)) return row;
  return Object.fromEntries(Object.entries(row).filter(([key]) => !keys.includes(key))) as T;
}
function pickKeys(row: object, keys: readonly string[]): Record<string, unknown> {
  return Object.fromEntries(Object.entries(row).filter(([key]) => keys.includes(key)));
}
/** Re-attach this device's own fields to rows that came from, or were merged with, the computer. */
function keepDeviceLocal(
  data: DotsData,
  bots: SongBotDocument["bots"],
  chats: SongBotDocument["chats"],
) {
  const botLocal = new Map(data.dots.map((bot) => [bot.id, pickKeys(bot, DEVICE_LOCAL_BOT_KEYS)]));
  const chatLocal = new Map(
    data.chats.map((chat) => [chat.draftId, pickKeys(chat, DEVICE_LOCAL_CHAT_KEYS)]),
  );
  return {
    dots: bots.map((bot) => ({ ...bot, ...botLocal.get(bot.id) })),
    chats: chats.map((chat) => ({ ...chat, ...chatLocal.get(chat.draftId) })),
  };
}
export function deviceDocument(data: DotsData): SongBotDocument {
  return {
    version: 1,
    bots: data.dots.map((bot) => withoutKeys(bot, DEVICE_LOCAL_BOT_KEYS)),
    spaces: data.spaces,
    projects: data.projects ?? [],
    chats: data.chats.map((chat) => withoutKeys(chat, DEVICE_LOCAL_CHAT_KEYS)),
  };
}
type Rows = "bots" | "spaces" | "projects" | "chats";
export const collections: Rows[] = ["bots", "spaces", "projects", "chats"];
export const rowId = (row: { id: string } | { draftId: string }) =>
  "id" in row ? row.id : row.draftId;
export type Tracked = Record<Rows, string[]>;
export function documentIds(document: SongBotDocument): Tracked {
  return Object.fromEntries(collections.map((key) => [key, document[key].map(rowId)])) as Tracked;
}
type AnyRow = SongBotDocument[Rows][number];
const fromRows = (pick: (key: Rows) => AnyRow[]): SongBotDocument =>
  Object.fromEntries([
    ["version", 1],
    ...collections.map((key) => [key, pick(key)]),
  ]) as SongBotDocument;
const byId = (rows: AnyRow[]) => new Map(rows.map((row) => [rowId(row), row]));

/*
 * Project order is the order of the Bots headings, carried by the order of the projects array. Rows
 * are merged one by one and keep their places, so order is merged separately: the side that moved a
 * project since the last sync wins, and the computer wins when the device did not.
 */
type ProjectRow = SongBotDocument["projects"][number];
const projectIds = (rows: readonly ProjectRow[]) => rows.map((row) => row.id);

/** Puts the rows named in `order` in that order, in the places they already take between them. */
function followOrder(rows: readonly ProjectRow[], order: readonly string[]): ProjectRow[] {
  const rank = new Map(order.map((id, index) => [id, index]));
  const ranked = rows
    .filter((row) => rank.has(row.id))
    .sort((a, b) => rank.get(a.id)! - rank.get(b.id)!);
  let next = 0;
  return rows.map((row) => (rank.has(row.id) ? ranked[next++]! : row));
}

/** Whether the ids both lists hold come in a different order. */
function reordered(before: readonly string[], after: readonly string[]): boolean {
  const inAfter = new Set(after);
  const shared = before.filter((id) => inAfter.has(id));
  const inShared = new Set(shared);
  return after.filter((id) => inShared.has(id)).some((id, index) => id !== shared[index]);
}

/**
 * The rows one computer speaks for, taken from each of the given documents. A row is judged by its
 * first appearance, so the order of the documents decides whose version names its computer.
 */
export function onlyOwned(owns: Owns, documents: SongBotDocument[]): SongBotDocument[] {
  const ids = new Map(
    collections.map((key) => {
      const judged = new Map<string, boolean>();
      for (const document of documents)
        for (const row of document[key])
          if (!judged.has(rowId(row))) judged.set(rowId(row), owns(key, row, document));
      return [key, judged] as const;
    }),
  );
  return documents.map((document) =>
    fromRows((key) => document[key].filter((row) => ids.get(key)!.get(rowId(row)))),
  );
}

/**
 * What a computer is sent: this device's version of the rows it owns, and its other rows exactly as
 * it has them, except that a row the person moved away is told where it went.
 */
export function composeForComputer(input: {
  data: DotsData;
  tracked: Tracked;
  remote: SongBotDocument;
  serverId: string;
  owns: Owns;
}): SongBotDocument {
  const { tracked, remote, serverId, owns } = input;
  const local = deviceDocument(input.data);
  return acceptableToComputer(
    fromRows((key) => {
      const here = byId(local[key]);
      const kept = remote[key].flatMap((theirs): AnyRow[] => {
        const id = rowId(theirs);
        const mine = here.get(id);
        if (owns(key, mine ?? theirs, mine ? local : remote)) {
          if (!tracked[key].includes(id)) return [theirs];
          return mine ? [mine] : [];
        }
        return mine && homeOf(key, theirs, remote) === serverId ? [mine] : [theirs];
      });
      const known = byId(remote[key]);
      const added = local[key].filter(
        (row) =>
          !known.has(rowId(row)) && tracked[key].includes(rowId(row)) && owns(key, row, local),
      );
      const rows = [...kept, ...added];
      if (key !== "projects") return rows;
      const spoken = local.projects.filter(
        (row) => tracked.projects.includes(row.id) && owns("projects", row, local),
      );
      return followOrder(rows as ProjectRow[], projectIds(spoken));
    }),
  );
}

/**
 * The last synced rows, plus rows this device synced before that name this computer. Used once, so
 * Bots removed while computers copied each other do not linger.
 */
export function withLingeringRows(
  data: DotsData,
  base: SongBotDocument,
  tracked: Tracked,
  serverId: string,
): SongBotDocument {
  const local = deviceDocument(data);
  return fromRows((key) => {
    const known = byId(base[key]);
    const lingering = local[key].filter(
      (row) =>
        !known.has(rowId(row)) &&
        tracked[key].includes(rowId(row)) &&
        homeOf(key, row, local) === serverId,
    );
    return [...base[key], ...lingering];
  });
}

/**
 * Device-only rows are not on the computer, so a shared row must not point at one: the computer rejects
 * the whole document for a project listing a bot it does not have, a Bot using a Space it does not
 * have, or a chat for a missing Bot. Drop only those references from what is sent; the device copy
 * keeps them, and no access is ever added.
 */
export function acceptableToComputer(document: SongBotDocument): SongBotDocument {
  const spaces = new Set(document.spaces.map((space) => space.id));
  const bots = document.bots.map((bot) => {
    let spaceId = bot.spaceId !== null && spaces.has(bot.spaceId) ? bot.spaceId : null;
    const authorized =
      bot.authorizedSpaceIds === undefined
        ? undefined
        : [...new Set(bot.authorizedSpaceIds)].filter((id) => spaces.has(id));
    if (authorized !== undefined && spaceId !== null && !authorized.includes(spaceId))
      spaceId = null;
    const { authorizedSpaceIds: _unused, ...rest } = bot;
    return { ...rest, spaceId, ...(authorized ? { authorizedSpaceIds: authorized } : {}) };
  });
  const botIds = new Set(bots.map((bot) => bot.id));
  return {
    ...document,
    bots,
    projects: document.projects.map((project) => ({
      ...project,
      spaceId: project.spaceId !== null && spaces.has(project.spaceId) ? project.spaceId : null,
      dotIds: [...new Set(project.dotIds)].filter((id) => botIds.has(id)),
    })),
    chats: document.chats.filter((chat) => botIds.has(chat.dotId)),
  };
}

/** Three-way row merge. Concurrent edits never replace a device row silently. */
export function mergeHostDocument(
  data: DotsData,
  base: SongBotDocument,
  remote: SongBotDocument,
): DotsData | null {
  const local = deviceDocument(data);
  const merged = { ...local };
  for (const key of collections) {
    const original = new Map(base[key].map((row) => [rowId(row), row]));
    const incoming = new Map(remote[key].map((row) => [rowId(row), row]));
    const rows = new Map(local[key].map((row) => [rowId(row), row]));
    for (const id of new Set([...original.keys(), ...incoming.keys()])) {
      const before = original.get(id);
      const next = incoming.get(id);
      const here = rows.get(id);
      if (equal(before, next)) continue;
      if (!equal(here, before) && !equal(here, next)) return null;
      if (next) rows.set(id, next);
      else if (
        (key === "spaces" && data.pages.some((page) => page.spaceId === id)) ||
        (key === "bots" && !!data.tasks[id])
      ) {
        // Keep the local copy needed by pages/unsent tasks; it is no longer host-owned.
        continue;
      } else rows.delete(id);
    }
    Object.assign(merged, { [key]: [...rows.values()] });
  }
  if (reordered(projectIds(base.projects), projectIds(remote.projects)))
    merged.projects = followOrder(merged.projects, projectIds(remote.projects));
  try {
    return settleDotsData({
      ...data,
      ...keepDeviceLocal(data, merged.bots, merged.chats),
      spaces: merged.spaces,
      projects: merged.projects,
    });
  } catch {
    return null;
  }
}

/** Explicit conflict resolution still retains device-only rows and every task/page body. */
export function resolveHostDocument(
  data: DotsData,
  base: SongBotDocument,
  remote: SongBotDocument,
  tracked: Tracked,
  device: boolean,
): DotsData {
  const local = deviceDocument(data);
  const merged = { ...local };
  for (const key of collections) {
    const rows = new Map(local[key].map((row) => [rowId(row), row]));
    const incoming = new Map(remote[key].map((row) => [rowId(row), row]));
    for (const id of new Set([...base[key].map(rowId), ...incoming.keys()])) {
      if (device && tracked[key].includes(id)) continue;
      const row = incoming.get(id);
      if (row) rows.set(id, row);
      else if (key === "spaces" && data.pages.some((page) => page.spaceId === id)) continue;
      else if (key === "bots" && !!data.tasks[id]) continue;
      else rows.delete(id);
    }
    Object.assign(merged, { [key]: [...rows.values()] });
  }
  if (!device) merged.projects = followOrder(merged.projects, projectIds(remote.projects));
  return settleDotsData({
    ...data,
    ...keepDeviceLocal(data, merged.bots, merged.chats),
    spaces: merged.spaces,
    projects: merged.projects,
  });
}

/**
 * The computer is the source of truth. When the computer changed while this device was editing, the
 * device's own edits are replayed on top of the computer's latest Bots: rows this device did not touch
 * follow the computer, rows it did touch keep the device's version. Tasks and pages are never dropped.
 */
export function rebaseHostDocument(
  data: DotsData,
  base: SongBotDocument,
  remote: SongBotDocument,
): DotsData {
  const local = deviceDocument(data);
  const merged = { ...local };
  for (const key of collections) {
    const original = new Map(base[key].map((row) => [rowId(row), row]));
    const incoming = new Map(remote[key].map((row) => [rowId(row), row]));
    const rows = new Map(local[key].map((row) => [rowId(row), row]));
    for (const id of new Set([...original.keys(), ...incoming.keys()])) {
      const here = rows.get(id);
      const next = incoming.get(id);
      // A row this device has never synced (no base) that the computer already holds is the
      // computer's: a device whose sync record was lost must not overwrite the computer's mascot,
      // name or links with its older copy.
      const unsynced = !original.has(id) && next !== undefined;
      if (!unsynced && !equal(here, original.get(id))) continue;
      if (next) rows.set(id, next);
      else if (
        (key === "spaces" && data.pages.some((page) => page.spaceId === id)) ||
        (key === "bots" && !!data.tasks[id])
      )
        continue;
      else rows.delete(id);
    }
    Object.assign(merged, { [key]: [...rows.values()] });
  }
  if (!reordered(projectIds(base.projects), projectIds(local.projects)))
    merged.projects = followOrder(merged.projects, projectIds(remote.projects));
  return settleDotsData({
    ...data,
    ...keepDeviceLocal(data, merged.bots, merged.chats),
    spaces: merged.spaces,
    projects: merged.projects,
  });
}
