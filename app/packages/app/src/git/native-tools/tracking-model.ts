import type { GitToolsRefsDetails } from "@getpaseo/protocol/git-tools";
import { reviewGitTracking, selectGitRef, type GitRefSelection } from "./refs-selection";

export function openGitTrackingForm(
  sourceKey: string,
  initialPage: GitToolsRefsDetails,
  branch: GitRefSelection,
) {
  let closed = false;
  let page = initialPage;
  let clear = false;
  let selected: { page: GitToolsRefsDetails; selection: GitRefSelection } | null = null;
  const listeners = new Set<() => void>();
  function derive() {
    const review =
      page.workspaceId !== initialPage.workspaceId || page.refsToken !== initialPage.refsToken
        ? { operation: null, problem: "stale-selection" as const }
        : reviewGitTracking({
            sourceKey,
            branchPage: initialPage,
            branch,
            clear,
            upstreamPage: selected?.page,
            upstream: selected?.selection,
          });
    return { clear, page, selectedRef: selected?.selection.ref ?? null, ...review };
  }
  let state = derive();
  function publish() {
    if (closed) return;
    state = derive();
    for (const listener of listeners) listener();
  }
  return {
    getState: () => state,
    subscribe(listener: () => void) {
      if (closed) return () => {};
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    applyPage(next: GitToolsRefsDetails) {
      if (!closed) {
        page = next;
        publish();
      }
    },
    selectUpstream(ref: string) {
      if (closed) return;
      const selection = selectGitRef(sourceKey, page, ref);
      selected = selection ? { page, selection } : null;
      publish();
    },
    setClear(next: boolean) {
      if (!closed) {
        clear = next;
        publish();
      }
    },
    close() {
      closed = true;
      listeners.clear();
    },
  };
}
