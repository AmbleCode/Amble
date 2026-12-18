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
  const seen = new Set<string>();
  const takeRows = (host: ArchiveListingHost): boolean => {
    const head = host.head ? readWorkspaceHead(host.serverId, host.head) : null;
    if (!head) return false;
    for (const row of head.rows) {
      if (input.includeBackground || !row.background) taken.push(row.workspace);
    }
    return true;
  };
  // A host is adopted once, when it is connected and lists its archive. A host still connecting, or
  // one whose features have not arrived, joins when it does, so a list opened right after the app
  // loads is not left without that host's archive for the whole time it is open. Returns whether
  // any host's rows were taken.
  const adoptHosts = (): boolean => {
    let took = false;
    for (const host of connectedArchiveHosts().listing) {
      if (!host.head || seen.has(host.serverId)) continue;
      seen.add(host.serverId);
      if (takeRows(host)) took = true;
      // A head that has not arrived yet is taken once when it does.
      else waiting.push(host);
    }
    return took;
  };
  adoptHosts();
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
  const takeArrivals = () => {
    let arrived = adoptHosts();
    for (let index = waiting.length - 1; index >= 0; index -= 1) {
      if (!takeRows(waiting[index])) continue;
      waiting.splice(index, 1);
      arrived = true;
    }
    if (!arrived) return;
    taken.sort(latestArchiveFirst);
    recompute();
  };
  const stopSessions = useSessionStore.subscribe((state, previous) => {
    if (state.sessions === previous.sessions) return;
    takeArrivals();
    recompute();
  });
  const stopHeads = onWorkspaceHeadsChange(takeArrivals);
  const stop = () => {
    stopSessions();
    stopHeads();
  };
  return { get: () => current, release: stop };
}
