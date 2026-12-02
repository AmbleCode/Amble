import type { ManagerProjectContext } from "@getpaseo/protocol/manager";

export interface ManagerProjectContextGroup {
  key: string;
  contexts: ManagerProjectContext[];
}

/** Project identity includes the computer; each workspace keeps its exact context. */
export function groupManagerProjectContexts(
  contexts: readonly ManagerProjectContext[],
): ManagerProjectContextGroup[] {
  const groups = new Map<string, ManagerProjectContextGroup>();
  for (const context of contexts) {
    const key = JSON.stringify([context.hostId, context.projectId]);
    let group = groups.get(key);
    if (!group) {
      group = { key, contexts: [] };
      groups.set(key, group);
    }
    group.contexts.push(context);
  }
  return [...groups.values()];
}
