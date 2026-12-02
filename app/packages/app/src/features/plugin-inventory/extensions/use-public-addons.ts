import { useCallback, useEffect, useState } from "react";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import { loadPublicAddons, type PublicAddonCatalog } from "./public-addons";

export interface PublicAddonState {
  catalog: PublicAddonCatalog | null;
  unavailable: boolean;
}

/**
 * Fixed public metadata only. A failure leaves the bundled catalog intact and is
 * reported separately; it never changes install eligibility or host authority.
 */
export function usePublicAddons(): PublicAddonState & { refresh(): void } {
  const visible = usePanelVisible();
  const [state, setState] = useState<PublicAddonState>({ catalog: null, unavailable: false });
  const [generation, setGeneration] = useState(0);
  const refresh = useCallback(() => setGeneration((value) => value + 1), []);
  useEffect(() => {
    if (!visible) return;
    const lifetime = new AbortController();
    void loadPublicAddons(lifetime.signal).then(
      (catalog) => {
        if (!lifetime.signal.aborted) setState({ catalog, unavailable: false });
        return undefined;
      },
      () => {
        if (!lifetime.signal.aborted) setState({ catalog: null, unavailable: true });
        return undefined;
      },
    );
    return () => lifetime.abort();
  }, [visible, generation]);
  return { ...state, refresh };
}
