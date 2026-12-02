import { useEffect, useRef, useState } from "react";
import type { BrowserProfilesBridge } from "./contracts";
import { openBrowserProfilesForm } from "./model";

export function useBrowserProfilesModel(bridge: BrowserProfilesBridge, initialProfileId: string) {
  const [model] = useState(() => openBrowserProfilesForm(bridge, initialProfileId));
  const lease = useRef({ generation: 0 });
  useEffect(() => {
    const owner = lease.current;
    const current = ++owner.generation;
    return () => {
      queueMicrotask(() => {
        if (owner.generation === current) model.close();
      });
    };
  }, [model]);
  return model;
}
