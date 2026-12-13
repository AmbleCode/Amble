import Constants from "expo-constants";
import * as Linking from "expo-linking";
import * as Notifications from "expo-notifications";
import { useEffect, useMemo } from "react";
import { AppState } from "react-native";
import type { PhoneDataExecuteRequest } from "@getpaseo/protocol/phone-data";
import { useHostFeature } from "@/runtime/host-features";
import {
  useHostRuntimeClient,
  useHostRuntimeConnectionStatus,
  useHosts,
} from "@/runtime/host-runtime";
import { phoneDataBuilt, phoneDataSupport } from "./build";
import { PhoneDataConfirmSheet } from "./confirm-sheet";
import { askOnPhone } from "./confirm-store";
import { executePhoneData, type PhoneDataContext } from "./executor";
import { allowPlaceMonitoring, syncPlaceMonitoring } from "./place-monitor";
import { createPhoneDataSources } from "./platform";
import { offersFor } from "./settings";
import { createShortcutRunner } from "./shortcuts";
import { PhoneDataError } from "./sources";
import { sharingFor, usePhoneDataStore } from "./store";

const createId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

function appScheme(): string {
  const scheme = Constants.expoConfig?.scheme;
  return (Array.isArray(scheme) ? scheme[0] : scheme) ?? "amble";
}

const shortcutRunner = createShortcutRunner({
  open: (url) => Linking.openURL(url),
  appActive: () => AppState.currentState === "active",
  scheme: appScheme(),
  // Ties an answer to the run that asked, so another app cannot answer for Shortcuts blindly.
  createToken: () => `${createId()}-${Math.random().toString(36).slice(2, 10)}`,
});

const sources = createPhoneDataSources({
  people: () => usePhoneDataStore.getState().people,
  addPerson: (person) => {
    const { people, setPeople } = usePhoneDataStore.getState();
    setPeople([...people.filter((entry) => entry.id !== person.id), person]);
  },
  places: () => usePhoneDataStore.getState().places,
  runShortcut: (name, input) => {
    // Only a Shortcut the person listed, under exactly that name.
    if (!usePhoneDataStore.getState().shortcuts.some((entry) => entry.name === name)) {
      return Promise.reject(new PhoneDataError("not_shared", "That Shortcut is not listed."));
    }
    return shortcutRunner.run(name, input);
  },
});

function contextFor(serverId: string, computer: string): PhoneDataContext {
  const state = () => usePhoneDataStore.getState();
  return {
    serverId,
    sharing: () => sharingFor(serverId),
    sources,
    places: () => state().places,
    rules: () => state().rules.filter((rule) => rule.serverId === serverId),
    addRule: async (rule) => {
      if (!(await allowPlaceMonitoring())) {
        throw new PhoneDataError("no_permission", "Location is not allowed in the background.");
      }
      state().addRule(rule);
      await syncPlaceMonitoring();
    },
    removeRule: async (id) => {
      state().removeRule(id);
      await syncPlaceMonitoring();
    },
    shortcuts: () => state().shortcuts,
    confirm: (prompt) => askOnPhone(prompt, computer),
    appActive: () => AppState.currentState === "active",
    now: () => new Date(),
    createId,
  };
}

/** Offers one connected computer what the person shares with it, and answers its requests. */
function ComputerRegistration({ serverId, label }: { serverId: string; label: string }) {
  const client = useHostRuntimeClient(serverId);
  const supported = useHostFeature(serverId, "phoneData");
  const connected = useHostRuntimeConnectionStatus(serverId) === "online";
  const sharing = usePhoneDataStore((state) => state.sharing[serverId]);
  const offers = useMemo(() => (sharing ? offersFor(sharing, phoneDataSupport()) : []), [sharing]);
  // Compared by value: saving an unrelated choice must not drop a waiting request.
  const offered = JSON.stringify(offers);

  useEffect(() => {
    if (!client || !supported || !connected) return;
    const list = JSON.parse(offered) as ReturnType<typeof offersFor>;
    if (list.length === 0) return;
    const registration = client.registerPhoneData({
      deviceName: Constants.deviceName || "Phone",
      offers: list,
    });
    const answer = async (request: PhoneDataExecuteRequest) => {
      const result = await executePhoneData(contextFor(serverId, label), request);
      usePhoneDataStore.getState().note({
        at: Date.now(),
        serverId,
        op: request.op,
        ...(request.agentTitle ? { agentTitle: request.agentTitle } : {}),
        ok: result.ok,
      });
      client.sendPhoneDataResponse(result);
    };
    const unsubscribe = registration.subscribe({
      snapshot: () => {},
      update: (message) => {
        if (message.type === "phone.data.execute.request") {
          void answer(message).catch((error) =>
            console.warn("[PhoneData] Could not answer a request", error),
          );
        }
      },
    });
    return () => {
      unsubscribe();
      void registration
        .release()
        .catch((error) => console.warn("[PhoneData] Could not stop sharing", error));
    };
  }, [client, connected, label, offered, serverId, supported]);

  return null;
}

/** Shortcuts answers, tapped place reminders, and place monitoring kept in step with choices. */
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
      void syncPlaceMonitoring().catch((error) =>
        console.warn("[PhoneData] Could not watch places", error),
      );
    };
    sync();
    const changes = usePhoneDataStore.subscribe((state, previous) => {
      if (
        state.places !== previous.places ||
        state.rules !== previous.rules ||
        state.sharing !== previous.sharing
      ) {
        sync();
      }
    });
    return () => {
      links.remove();
      taps.remove();
      changes();
    };
  }, []);
}

function PhoneDataRuntime() {
  usePhoneDataEvents();
  const hosts = useHosts();
  return (
    <>
      {hosts.map((host) => (
        <ComputerRegistration key={host.serverId} serverId={host.serverId} label={host.label} />
      ))}
      <PhoneDataConfirmSheet />
    </>
  );
}

/** Nothing runs in a build without phone data. */
export function PhoneDataHost() {
  return phoneDataBuilt() ? <PhoneDataRuntime /> : null;
}
