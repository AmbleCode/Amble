import type { Agent, WorkspaceDescriptor } from "@/stores/session-store";

export interface LibraryDirectoryHost {
  serverId: string;
  agents: ReadonlyMap<string, Agent>;
  workspaces: ReadonlyMap<string, WorkspaceDescriptor>;
}
type DirectorySession = Omit<LibraryDirectoryHost, "serverId">;

/** Keep stream chunks, terminal output and unrelated hosts out of Library projection. */
export function createLibraryDirectorySelector(serverIds: readonly string[]) {
  let previous: LibraryDirectoryHost[] = [];
  return (state: {
    sessions: Record<string, DirectorySession | undefined>;
  }): LibraryDirectoryHost[] => {
    let index = 0;
    let unchanged = true;
    for (const serverId of serverIds) {
      const session = state.sessions[serverId];
      if (!session) continue;
      const old = previous[index++];
      if (
        old?.serverId !== serverId ||
        old.agents !== session.agents ||
        old.workspaces !== session.workspaces
      ) {
        unchanged = false;
        break;
      }
    }
    if (unchanged && index === previous.length) return previous;
    const next = serverIds.flatMap((serverId) => {
      const session = state.sessions[serverId];
      return session ? [{ serverId, agents: session.agents, workspaces: session.workspaces }] : [];
    });
    previous = next;
    return next;
  };
}
