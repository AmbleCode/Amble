import * as Linking from "expo-linking";
import * as Notifications from "expo-notifications";
import { useEffect, useSyncExternalStore } from "react";
import { pluginRegistry } from "@/plugins/registry";
import {
  useHostRuntimeClient,
  useHostRuntimeConnectionStatus,
  useHosts,
} from "@/runtime/host-runtime";
import { syncAskScreenMarker } from "./ask-screen";
import { PHONE_DATA_ADDON_ID } from "./bridge";
import { phoneDataBuilt } from "./build";
import { PhoneDataConfirmSheet } from "./confirm-sheet";
import { appScheme, shortcutRunner } from "./device-data";
import { syncPlaceMonitoring } from "./place-monitor";
import { usePhoneDataStore } from "./store";

/** Stops sharing with a computer whose add-on was disabled, and forgets one that removed it. */
function ComputerWatch({ serverId }: { serverId: string }) {
  const client = useHostRuntimeClient(serverId);
  const connected = useHostRuntimeConnectionStatus(serverId) === "online";
  const loaded = useSyncExternalStore(
    pluginRegistry.subscribe,
    () => pluginRegistry.getCatalogStatus(serverId) === "ready",
  );
  const running = useSyncExternalStore(pluginRegistry.subscribe, () =>
    pluginRegistry
      .getSnapshot()
      .some((plugin) => plugin.serverId === serverId && plugin.id === PHONE_DATA_ADDON_ID),
  );
  const shares = usePhoneDataStore(
    (state) => serverId in state.sharing || state.rules.some((rule) => rule.serverId === serverId),
  );

  useEffect(() => {
    if (!shares || !client || !connected || !loaded) return;
    if (running) {
      usePhoneDataStore.getState().setSuspended(serverId, false);
      return;
    }
    usePhoneDataStore.getState().setSuspended(serverId, true);
    let current = true;
    void client
      .listPlugins()
      .then((installed) => {
        if (!current) return undefined;
        const state = usePhoneDataStore.getState();
        if (installed.some((plugin) => plugin.id === PHONE_DATA_ADDON_ID)) {
          state.setSuspended(serverId, true);
        } else {
          state.forgetComputer(serverId);
        }
        return undefined;
      })
      .catch((error) => console.warn("[PhoneData] Could not check the add-on", error));
    return () => {
      current = false;
    };
  }, [client, connected, loaded, running, serverId, shares]);

  return null;
}

/** Shortcuts answers, tapped place reminders, and what the system watches kept in step. */
function usePhoneDataEvents(): void {
  useEffect(() => {
    const links = Linking.addEventListener("url", ({ url }) => {
      shortcutRunner.handle(url);
    });
    const taps = Notifications.addNotificationResponseReceivedListener((response) => {
      const id = response.notification.request.content.data?.amblePlaceRule;
      const rule = usePhoneDataStore.getState().rules.find((entry) => entry.id === id);
      if (!rule) return;
      void Linking.openURL(`${appScheme()}://new?text=${encodeURIComponent(rule.message)}`);
    });
    const sync = () => {
      void Promise.all([syncPlaceMonitoring(), syncAskScreenMarker()]).catch((error) =>
        console.warn("[PhoneData] Could not apply the choices", error),
      );
    };
    if (usePhoneDataStore.persist.hasHydrated()) sync();
    const hydration = usePhoneDataStore.persist.onFinishHydration(sync);
    const changes = usePhoneDataStore.subscribe((state, previous) => {
      if (
        state.places !== previous.places ||
        state.rules !== previous.rules ||
        state.sharing !== previous.sharing ||
        state.suspended !== previous.suspended
      ) {
        sync();
      }
    });
    return () => {
      links.remove();
      taps.remove();
      hydration();
      changes();
    };
  }, []);
}

/** A computer removed from this phone takes what was shared with it along. */
function useForgetRemovedComputers(serverIds: string): void {
  useEffect(() => {
    const known = new Set(JSON.parse(serverIds) as string[]);
    // An empty list may only mean the saved computers are not loaded yet.
    if (known.size === 0) return;
    const { sharing, rules, forgetComputer } = usePhoneDataStore.getState();
    for (const serverId of new Set([...Object.keys(sharing), ...rules.map((r) => r.serverId)])) {
      if (!known.has(serverId)) forgetComputer(serverId);
    }
  }, [serverIds]);
}

function PhoneDataRuntime() {
  usePhoneDataEvents();
  const hosts = useHosts();
  useForgetRemovedComputers(JSON.stringify(hosts.map((host) => host.serverId)));
  return (
    <>
      {hosts.map((host) => (
        <ComputerWatch key={host.serverId} serverId={host.serverId} />
      ))}
      <PhoneDataConfirmSheet />
    </>
  );
}

/** Nothing runs in a build without phone data. */
export function PhoneDataHost() {
  return phoneDataBuilt() ? <PhoneDataRuntime /> : null;
}
