import { Platform } from "react-native";
import { create } from "zustand";
import { useBrowserStore } from "@/desktop/browser/store";
import { useWorkspaceLayoutStore } from "@/stores/workspace-layout-store";
import { openStudioPreview, type OpenStudioPreviewInput } from "./open-preview";

// Transient launch state: restoring a tab after a reload shows its ordinary Start
// screen rather than a spinner for an attempt that no longer exists.
const useStartingPreviews = create<{ owners: Record<string, object> }>(() => ({ owners: {} }));

export function useStudioPreviewStarting(browserId: string) {
  return useStartingPreviews((state) => Boolean(state.owners[browserId]));
}

export interface StartingStudioPreview {
  complete(input: Pick<OpenStudioPreviewInput, "url" | "remoteTarget">): void;
  dispose(): void;
}

/** Reserve the real preview tab before waiting for services; never load an unready URL. */
export function openStartingStudioPreview(
  input: OpenStudioPreviewInput,
): StartingStudioPreview | null {
  if (Platform.OS !== "web" || input.isCompact) return null;
  let opened: { tabId: string; browserId: string } | undefined;
  const owner = {};
  void openStudioPreview({
    ...input,
    awaitingStart: true,
    waitUntilLoaded: undefined,
    onOpened: (tab) => {
      if (tab.target.kind !== "browser") return;
      const browserId = tab.target.browserId;
      opened = { tabId: tab.tabId, browserId };
      useStartingPreviews.setState((state) => ({
        owners: { ...state.owners, [browserId]: owner },
      }));
    },
  });
  if (!opened) return null;
  const { tabId, browserId } = opened;
  const owns = () => useStartingPreviews.getState().owners[browserId] === owner;
  const dispose = () => {
    if (!owns()) return;
    useStartingPreviews.setState((state) => {
      const owners = { ...state.owners };
      delete owners[browserId];
      return { owners };
    });
  };
  return {
    complete: (ready) => {
      if (!owns()) return;
      const store = useWorkspaceLayoutStore.getState();
      const tab = store
        .getWorkspaceTabs(input.workspaceKey)
        .find((candidate) => candidate.tabId === tabId);
      // Closing a loading preview must not recreate it when startup finishes.
      if (tab?.target.kind === "browser" && tab.target.browserId === browserId) {
        const state =
          tab.state && typeof tab.state === "object" && !Array.isArray(tab.state) ? tab.state : {};
        store.setTabState(input.workspaceKey, tabId, {
          ...state,
          awaitingStart: false,
          serviceUrl: ready.remoteTarget ? null : ready.url,
          remoteStudio: ready.remoteTarget ?? null,
        });
        useBrowserStore.getState().updateBrowser(browserId, {
          url: ready.remoteTarget ? "about:blank" : ready.url,
        });
      }
      dispose();
    },
    dispose,
  };
}
