import { useMemo } from "react";
import { useSessionStore } from "@/stores/session-store";
import { botsHomeViewKeys, type ListedProject } from "./model";

/** The same project list without Bot storage; unchanged, and the same array, when there is none. */
export function useWithoutBotsHome<T extends ListedProject>(projects: T[]): T[] {
  // A joined string, so a workspace update that changes nothing here does not re-render.
  const hidden = useSessionStore((state) =>
    botsHomeViewKeys(
      projects,
      (serverId) => state.sessions[serverId]?.workspaces.values() ?? [],
    ).join("\n"),
  );
  return useMemo(() => {
    if (!hidden) return projects;
    const keys = new Set(hidden.split("\n"));
    return projects.filter((project) => !keys.has(project.viewKey));
  }, [projects, hidden]);
}
