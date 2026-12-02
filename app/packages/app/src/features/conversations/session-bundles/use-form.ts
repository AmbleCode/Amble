import { useEffect, useLayoutEffect, useState, useSyncExternalStore } from "react";
import * as Clipboard from "expo-clipboard";
import { openSessionBundleForm } from "./model";
import type { SessionBundleClient } from "./read";
import type { SessionLinkDependencies } from "./link-model";

export function useSessionBundleForm(
  client: SessionBundleClient | null,
  workspaceId: string,
  sharing: SessionLinkDependencies | null = null,
) {
  const [model] = useState(() =>
    openSessionBundleForm(
      client,
      workspaceId,
      async (raw) => {
        if (!(await Clipboard.setStringAsync(raw))) throw new Error("Clipboard unavailable");
      },
      sharing,
    ),
  );
  useLayoutEffect(() => {
    model.updateSharing(sharing);
  }, [model, sharing]);
  useEffect(() => {
    model.activate();
    void model.loadConversations();
    return model.close;
  }, [model]);
  return { model, state: useSyncExternalStore(model.subscribe, model.getState, model.getState) };
}
