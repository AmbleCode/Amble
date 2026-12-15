// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { useSessionStore } from "@/stores/session-store";
import { onWorkspaceHeadsChange, readWorkspaceHead } from "./head";
import { connectedArchiveHosts, isWorkspaceActive, type ArchiveListingHost } from "./host-search";
import { latestArchiveFirst, type ArchivedWorkspace } from "./hosts";

export interface HeldArchivedWorkspaces {
  /** Latest archive first. The same array until a workspace leaves. */
  get(): readonly ArchivedWorkspace[];
  release(): void;
}

function stillArchived(workspaces: readonly ArchivedWorkspace[]): readonly ArchivedWorkspace[] {
  return workspaces.filter(
    (workspace) => !isWorkspaceActive(workspace.serverId, workspace.workspaceId),
  );
}

/**
 * The latest archived workspaces in the connected hosts' synced heads, taken now and held. A
 * workspace archived later does not enter, so a list built on them never grows under the user.
 * A workspace unarchived since leaves, and the next older one moves up. A host that keeps no head
 * adds none.
 */
export function holdLatestArchivedWorkspaces(input: {
  includeBackground: boolean;
  onChange(): void;
}): HeldArchivedWorkspaces {
  const taken: ArchivedWorkspace[] = [];
  const waiting: ArchiveListingHost[] = [];
  const takeRows = (host: ArchiveListingHost): boolean => {
    const head = host.head ? readWorkspaceHead(host.serverId, host.head) : null;
    if (!head) return false;
    for (const row of head.rows) {
      if (input.includeBackground || !row.background) taken.push(row.workspace);
    }
    return true;
  };
  for (const host of connectedArchiveHosts().listing) {
    // A head that has not arrived yet is taken once when it does, so a list opened right after
    // the app loads is not left without the archive for the whole time it is open.
    if (host.head && !takeRows(host)) waiting.push(host);
  }
  taken.sort(latestArchiveFirst);
  let current = stillArchived(taken);
  const recompute = () => {
    const next = stillArchived(taken);
    if (next.length === current.length && next.every((row, index) => row === current[index])) {
      return;
    }
    current = next;
    input.onChange();
  };
  const stopSessions = useSessionStore.subscribe((state, previous) => {
    if (state.sessions === previous.sessions) return;
    recompute();
  });
  const stopHeads = waiting.length
    ? onWorkspaceHeadsChange(() => {
        let arrived = false;
        for (let index = waiting.length - 1; index >= 0; index -= 1) {
          if (!takeRows(waiting[index])) continue;
          waiting.splice(index, 1);
          arrived = true;
        }
        if (!arrived) return;
        taken.sort(latestArchiveFirst);
        recompute();
      })
    : () => {};
  const stop = () => {
    stopSessions();
    stopHeads();
  };
  return { get: () => current, release: stop };
}
