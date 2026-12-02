import { useCallback, useEffect, useState } from "react";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { loadReleaseDownloads, type ExtensionDownloads } from "./release-downloads";

const NONE: readonly string[] = [];

export function useReleaseDownloads() {
  const visible = usePanelVisible();
  const [downloads, setDownloads] = useState<ExtensionDownloads>({});
  const [missing, setMissing] = useState<readonly string[]>(NONE);
  const [unavailable, setUnavailable] = useState(false);
  const [checked, setChecked] = useState(false);
  const [generation, setGeneration] = useState(0);
  const refresh = useCallback(() => setGeneration((value) => value + 1), []);
  useEffect(() => {
    if (!visible) return;
    const lifetime = new AbortController();
    const absent: string[] = [];
    void loadReleaseDownloads(lifetime.signal, undefined, (id) => absent.push(id)).then(
      (result) => {
        if (lifetime.signal.aborted) return;
        setDownloads(result);
        setMissing(absent.length ? absent : NONE);
        setUnavailable(false);
        setChecked(true);
        return undefined;
      },
      () => {
        if (!lifetime.signal.aborted) setUnavailable(true);
      },
    );
    return () => lifetime.abort();
  }, [visible, generation]);
  return { downloads, missing, unavailable, checked, refresh };
}
