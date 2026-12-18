import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useAppVisible } from "@/hooks/use-app-visible";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import {
  getAccountBridge,
  getAccountSessionGeneration,
  isAccountSessionCurrent,
  subscribeAccountSession,
} from "@/features/account-billing/account";
import { createPeopleSession, PeopleUnavailable } from "./session";
import { exchangePeople } from "./transport";
import { supportsPeopleClient } from "./availability";
export { supportsPeopleClient } from "./availability";

/** The installation lifetime bounds every account request from this plugin. */
export function createPeopleClient(lifetime: AbortSignal) {
  return {
    useAccount(active = true) {
      const appVisible = useAppVisible();
      const parentVisible = usePanelVisible();
      const store = useMemo(
        () =>
          createPeopleSession({
            lifetime,
            subscribe: subscribeAccountSession,
            current: (identity) => isAccountSessionCurrent(identity.userId, identity.generation),
            exchange: exchangePeople,
            createId: () => {
              if (lifetime.aborted || !globalThis.crypto?.randomUUID)
                throw new Error("TEAMS_PEOPLE_UNAVAILABLE");
              return globalThis.crypto.randomUUID();
            },
            async read() {
              if (!supportsPeopleClient) throw new PeopleUnavailable("client-outdated");
              const bridge = getAccountBridge();
              if (!bridge) throw new PeopleUnavailable("client-outdated");
              const status = await bridge.request({ action: "status" });
              if (status.phase === "signed-out") return null;
              if (status.phase === "unconfigured") throw new PeopleUnavailable("not-configured");
              if (status.phase === "signing-in") throw new PeopleUnavailable("signing-in");
              if (status.phase !== "connected" || !status.userId)
                throw new PeopleUnavailable("unreachable");
              const generation = getAccountSessionGeneration();
              if (!isAccountSessionCurrent(status.userId, generation))
                throw new Error("ACCOUNT_AUTH_REQUIRED");
              return { userId: status.userId, generation };
            },
          }),
        [],
      );
      useEffect(() => store.start(), [store]);
      useEffect(
        () => store.setActive(active && appVisible && parentVisible),
        [active, appVisible, parentVisible, store],
      );
      return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
    },
  };
}
