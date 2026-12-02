import type { WorkspaceStructureProject } from "./workspace-structure";
import { normalizeProjectGroups, type ProjectGroup } from "@/stores/project-groups-store";

export function chatProjectAliases(
  projects: readonly WorkspaceStructureProject[],
): Map<string, string> {
  return new Map(
    projects.flatMap((project) =>
      (project.previousViewKeys ?? []).map((key) => [key, project.viewKey] as const),
    ),
  );
}

/** Retain the first saved position when several placements become one group. */
export function remapProjectKeys(keys: string[], aliases: ReadonlyMap<string, string>): string[] {
  if (!keys.some((key) => aliases.has(key))) return keys;
  return [...new Set(keys.map((key) => aliases.get(key) ?? key))];
}

export function remapProjectRecord<T>(
  record: Record<string, T>,
  aliases: ReadonlyMap<string, string>,
  merge: (current: T, previous: T) => T = (current) => current,
): Record<string, T> {
  if (![...aliases.keys()].some((key) => Object.hasOwn(record, key))) return record;
  const next = { ...record };
  for (const [previous, key] of aliases) {
    if (!Object.hasOwn(record, previous) || previous === key) continue;
    next[key] = Object.hasOwn(next, key) ? merge(next[key], record[previous]) : record[previous];
    delete next[previous];
  }
  return next;
}

export function remapProjectGroups(
  groups: ProjectGroup[],
  aliases: ReadonlyMap<string, string>,
): ProjectGroup[] {
  const next = groups.map((group) => {
    const keys = remapProjectKeys(group.keys, aliases);
    return keys === group.keys ? group : { ...group, keys };
  });
  return next.every((group, index) => group === groups[index])
    ? groups
    : normalizeProjectGroups(next);
}

function samePreference(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  return (
    left instanceof Set &&
    right instanceof Set &&
    left.size === right.size &&
    [...left].every((key) => right.has(key))
  );
}

export interface ProjectPreferenceStore<T> {
  getState(): T;
  setState(patch: Partial<T>): void;
  subscribe(listener: () => void): () => void;
  persist: {
    hasHydrated(): boolean;
    onFinishHydration(listener: () => void): () => void;
  };
}

/** Also handles late disk hydration and older keys arriving through list sync. */
export function watchProjectPreferenceAliases<T>(
  store: ProjectPreferenceStore<T>,
  migrate: (state: T) => Partial<T>,
): () => void {
  let applying = false;
  const apply = () => {
    if (applying || !store.persist.hasHydrated()) return;
    const state = store.getState();
    const patch = migrate(state);
    const changed = (Object.keys(patch) as Array<keyof T>).some(
      (key) => !samePreference(state[key], patch[key]),
    );
    if (!changed) return;
    applying = true;
    try {
      store.setState(patch);
    } finally {
      applying = false;
    }
  };
  const unsubscribe = store.subscribe(apply);
  const unhydrate = store.persist.onFinishHydration(apply);
  apply();
  return () => {
    unsubscribe();
    unhydrate();
  };
}
