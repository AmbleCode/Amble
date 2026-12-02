import { useCallback, useMemo } from "react";
import { getIsElectron } from "@/constants/platform";
import { useBrowserStore } from "@/desktop/browser/store";
import type { WorkspaceTabDescriptor } from "@/screens/workspace/workspace-tabs-types";

export interface BrowserTabAudioControl {
  muted: boolean;
  setMuted: (muted: boolean) => void;
}

/** Only ordinary desktop browser tabs own a local Chromium guest. */
export function chromiumBrowserTabId(
  tab: WorkspaceTabDescriptor,
  electron: boolean,
): string | null {
  if (!electron || tab.target.kind !== "browser") return null;
  const state = tab.state;
  if (state && typeof state === "object" && !Array.isArray(state) && state.ambleView === "studio")
    return null;
  return tab.target.browserId;
}

export function useBrowserTabAudio(
  tab: WorkspaceTabDescriptor,
): BrowserTabAudioControl | undefined {
  const browserId = chromiumBrowserTabId(tab, getIsElectron());
  const muted = useBrowserStore((state) =>
    browserId && state.browsersById[browserId]
      ? Boolean(state.browsersById[browserId].audioMuted)
      : undefined,
  );
  const setMuted = useCallback(
    (audioMuted: boolean) => {
      if (browserId) useBrowserStore.getState().updateBrowser(browserId, { audioMuted });
    },
    [browserId],
  );
  return useMemo(() => (muted === undefined ? undefined : { muted, setMuted }), [muted, setMuted]);
}

type AudioWebview = HTMLElement & { setAudioMuted(muted: boolean): void };

/** Follows the guest lifetime, including parked guests and replacement attachments. */
export function bindBrowserWebviewAudio(
  webview: HTMLElement,
  browserId: string,
  initiallyReady = false,
): () => void {
  let ready = initiallyReady;
  const sync = () => {
    if (!ready) return;
    const browser = useBrowserStore.getState().browsersById[browserId];
    if (browser) (webview as AudioWebview).setAudioMuted(Boolean(browser.audioMuted));
  };
  const onAttached = () => {
    ready = false;
  };
  const onReady = () => {
    ready = true;
    sync();
  };
  webview.addEventListener("did-attach", onAttached);
  webview.addEventListener("dom-ready", onReady);
  const unsubscribe = useBrowserStore.subscribe((state, previous) => {
    if (state.browsersById[browserId]?.audioMuted !== previous.browsersById[browserId]?.audioMuted)
      sync();
  });
  sync();
  return () => {
    unsubscribe();
    webview.removeEventListener("did-attach", onAttached);
    webview.removeEventListener("dom-ready", onReady);
  };
}
