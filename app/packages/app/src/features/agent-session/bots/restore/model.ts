import {
  emptyBotsPolicy,
  readDotsData,
  type DotsData,
  type Dot,
  type Page,
  type Space,
  type BotsProject,
} from "../model";

// Existing clipboard backups are pretty-printed; bound input separately from compact stored data.
export const SONG_BACKUP_MAX_CHARACTERS = 8_000_000;
const MAX_STORED_CHARACTERS = 4_000_000;
export interface BotsRestorePlan {
  base: string;
  data: DotsData;
  added: { spaces: number; dots: number; pages: number; taskDrafts: number; projects?: number };
  excluded: {
    chatLinks: number;
    linkedSpaces: number;
    sharedPages: number;
    pendingOperations: number;
  };
  importedIds: string[];
}
export class BotsRestoreError extends Error {
  constructor(
    readonly code:
      | "DOTS_RESTORE_INVALID"
      | "DOTS_RESTORE_LIMIT"
      | "DOTS_RESTORE_STALE"
      | "DOTS_RESTORE_UNAVAILABLE"
      | "DOTS_RESTORE_SAVE_UNCONFIRMED",
  ) {
    super(code);
    this.name = "SongRestoreError";
  }
}
export function prepareBotsRestore(
  current: DotsData,
  text: string,
  createId: () => string,
): BotsRestorePlan {
  if (text.length > SONG_BACKUP_MAX_CHARACTERS) throw new BotsRestoreError("DOTS_RESTORE_LIMIT");
  let incoming: DotsData;
  try {
    incoming = readDotsData(JSON.parse(text));
  } catch {
    throw new BotsRestoreError("DOTS_RESTORE_INVALID");
  }
  const used = new Set(
    [...current.spaces, ...current.dots, ...current.pages, ...(current.projects ?? [])].map(
      (row) => row.id,
    ),
  );
  const allocate = () => {
    const id = createId();
    if (!id || id.length > 120 || used.has(id)) throw new BotsRestoreError("DOTS_RESTORE_INVALID");
    used.add(id);
    return id;
  };
  const spaceIds = new Map(incoming.spaces.map((row) => [row.id, allocate()]));
  const dotIds = new Map(incoming.dots.map((row) => [row.id, allocate()]));
  const pageIds = new Map(incoming.pages.map((row) => [row.id, allocate()]));
  const projectIds = new Map((incoming.projects ?? []).map((row) => [row.id, allocate()]));
  const projects: BotsProject[] = (incoming.projects ?? []).map((row) => ({
    id: projectIds.get(row.id)!,
    name: row.name,
    spaceId: row.spaceId ? spaceIds.get(row.spaceId)! : null,
    dotIds: row.dotIds.map((id) => dotIds.get(id)!),
  }));
  const spaces: Space[] = incoming.spaces.map((row) => ({
    id: spaceIds.get(row.id)!,
    name: row.name,
    description: row.description,
  }));
  const dots: Dot[] = incoming.dots.map((row) => ({
    id: dotIds.get(row.id)!,
    name: row.name,
    instructions: row.instructions,
    spaceId: row.spaceId ? spaceIds.get(row.spaceId)! : null,
    authorizedSpaceIds: (row.authorizedSpaceIds ?? (row.spaceId ? [row.spaceId] : [])).map(
      (id) => spaceIds.get(id)!,
    ),
    policy: emptyBotsPolicy(),
    ...(row.modelBinding ? { modelBinding: row.modelBinding } : {}),
    ...(row.profileBinding ? { profileBinding: row.profileBinding } : {}),
  }));
  const pages: Page[] = incoming.pages.map((row) => ({
    id: pageIds.get(row.id)!,
    spaceId: spaceIds.get(row.spaceId)!,
    parentId: row.parentId ? pageIds.get(row.parentId)! : null,
    title: row.title,
    content: row.content,
    revision: 1,
    updatedAt: row.updatedAt,
  }));
  const tasks = { ...current.tasks };
  const taskSources = { ...current.taskSources };
  let taskDrafts = 0;
  for (const [oldId, id] of dotIds) {
    if (Object.hasOwn(incoming.tasks, oldId)) {
      tasks[id] = incoming.tasks[oldId];
      taskDrafts++;
    }
    if (incoming.taskSources && Object.hasOwn(incoming.taskSources, oldId))
      taskSources[id] = incoming.taskSources[oldId];
  }
  let data: DotsData;
  try {
    data = readDotsData({
      ...current,
      spaces: [...current.spaces, ...spaces],
      dots: [...current.dots, ...dots],
      pages: [...current.pages, ...pages],
      ...(current.projects || incoming.projects
        ? { projects: [...(current.projects ?? []), ...projects] }
        : {}),
      tasks,
      ...(Object.keys(taskSources).length ? { taskSources } : {}),
    });
  } catch {
    throw new BotsRestoreError("DOTS_RESTORE_LIMIT");
  }
  if (JSON.stringify(data).length > MAX_STORED_CHARACTERS)
    throw new BotsRestoreError("DOTS_RESTORE_LIMIT");
  return {
    base: JSON.stringify(current),
    data,
    added: {
      spaces: spaces.length,
      dots: dots.length,
      pages: pages.length,
      taskDrafts,
      ...(projects.length ? { projects: projects.length } : {}),
    },
    excluded: {
      chatLinks: incoming.chats.length,
      linkedSpaces: incoming.spaces.filter((row) => row.hostBinding).length,
      sharedPages: incoming.pages.filter((row) => row.sharedBase || row.provenance).length,
      pendingOperations: incoming.pages.filter((row) => row.pendingShare || row.pendingDelete)
        .length,
    },
    importedIds: [
      ...spaceIds.values(),
      ...dotIds.values(),
      ...pageIds.values(),
      ...projectIds.values(),
    ],
  };
}
