import { useCallback, useSyncExternalStore } from "react";
import { previewProjectKey } from "../targets/model";
import { readPreviewDefaultScript, usePreviewDefaultScripts } from "./store";

export { readPreviewDefaultScript, usePreviewDefaultScripts } from "./store";

export interface PreviewDefaultScript {
  /** The saved script for this project on this device, or undefined when unset. */
  scriptName: string | undefined;
  setDefault(scriptName: string): void;
  clearDefault(): void;
}

/**
 * The device-local default script for one project. An unknown host or project has
 * no key, so it reads and writes nothing rather than storing a value nobody reads.
 */
export function usePreviewDefaultScript(
  serverId: string | null,
  projectId: string | null,
): PreviewDefaultScript {
  const key = serverId && projectId ? previewProjectKey(serverId, projectId) : null;
  const scriptName = usePreviewDefaultScripts((state) =>
    key ? state.byProject[key]?.scriptName : undefined,
  );
  const setDefault = useCallback(
    (name: string) => {
      if (key) usePreviewDefaultScripts.getState().set(key, name);
    },
    [key],
  );
  const clearDefault = useCallback(() => {
    if (key) usePreviewDefaultScripts.getState().clear(key);
  }, [key]);
  return { scriptName, setDefault, clearDefault };
}

const subscribeHydration = (notify: () => void) => {
  const started = usePreviewDefaultScripts.persist.onHydrate(notify);
  const finished = usePreviewDefaultScripts.persist.onFinishHydration(notify);
  return () => {
    started();
    finished();
  };
};
/** Automatic selection waits for the persisted device preference. */
export function usePreviewDefaultScriptHydrated(): boolean {
  return useSyncExternalStore(
    subscribeHydration,
    usePreviewDefaultScripts.persist.hasHydrated,
    () => false,
  );
}
