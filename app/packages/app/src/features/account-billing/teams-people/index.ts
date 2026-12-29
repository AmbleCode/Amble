import { useEffect, useMemo, useSyncExternalStore } from "react";
import { useAppVisible } from "@/hooks/use-app-visible";
import { usePanelVisible } from "@/components/settings/panel-visibility";
import {
  getAccountBridge,
  getAccountSessionGeneration,
  isAccountSessionCurrent,
  subscribeAccountSession,
} from "@/features/account-billing/account";
import { exchangeOrganization } from "@/features/account-billing/organizations/transport";
import { createPeopleSession, PeopleUnavailable } from "./session";
import { exchangePeople } from "./transport";
import { supportsPeopleClient } from "./availability";
export { supportsPeopleClient } from "./availability";

/**
 * Whether the account service offers Team to this account. Asked once per sign-in: a service
 * that does not answer leaves the plugin's own member controls in place.
 */
function membershipReader() {
  const answers = new Map<string, Promise<{ membership?: "team" }>>();
  return (userId: string) => {
    const key = `${userId}:${getAccountSessionGeneration()}`;
    let answer = answers.get(key);
    if (!answer) {
      answer = exchangeOrganization(userId, { kind: "list", orgId: null }).then(
        () => ({ membership: "team" as const }),
        () => ({}),
      );
      answers.set(key, answer);
    }
    return answer;
  };
}

/** The installation lifetime bounds every account request from this plugin. */
export function createPeopleClient(lifetime: AbortSignal) {
  return {
    useAccount(active = true) {
      const appVisible = useAppVisible();
      const parentVisible = usePanelVisible();
      const store = useMemo(() => {
        const membership = membershipReader();
        return createPeopleSession({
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
            return { userId: status.userId, generation, ...(await membership(status.userId)) };
          },
        });
      }, []);
      useEffect(() => store.start(), [store]);
      useEffect(
        () => store.setActive(active && appVisible && parentVisible),
        [active, appVisible, parentVisible, store],
      );
      return useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
    },
  };
}
