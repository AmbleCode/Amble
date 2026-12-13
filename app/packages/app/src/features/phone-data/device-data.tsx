import type { PluginDeviceData, PluginDeviceDataRequest } from "@getpaseo/plugin/client";
import Constants from "expo-constants";
import * as Linking from "expo-linking";
import { AppState } from "react-native";
import { z } from "zod";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import { phoneDataBuilt, phoneDataSupport } from "./build";
import { askOnPhone } from "./confirm-store";
import { executePhoneData, type PhoneDataContext } from "./executor";
import { allowPlaceMonitoring, syncPlaceMonitoring } from "./place-monitor";
import { createPhoneDataSources } from "./platform";
import { offersFor } from "./settings";
import { PhoneDataSettingsSection } from "./settings-section";
import { createShortcutRunner } from "./shortcuts";
import { PhoneDataError } from "./sources";
import { sharingFor, usePhoneDataStore } from "./store";

const createId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export function appScheme(): string {
  const scheme = Constants.expoConfig?.scheme;
  return (Array.isArray(scheme) ? scheme[0] : scheme) ?? "amble";
}

export const shortcutRunner = createShortcutRunner({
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

const computerName = (serverId: string) =>
  getHostRuntimeStore()
    .getHosts()
    .find((host) => host.serverId === serverId)?.label ?? serverId;

function contextFor(serverId: string): PhoneDataContext {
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
    confirm: (prompt) => askOnPhone(prompt, computerName(serverId)),
    appActive: () => AppState.currentState === "active",
    now: () => new Date(),
    createId,
  };
}

/** A request comes from add-on code, so its shape is checked before anything reads it. */
const RequestSchema = z.object({
  requestId: z.string().min(1).max(100),
  agentId: z.string().max(200),
  agentTitle: z.string().max(200).optional(),
  op: z.string().min(1).max(60),
  args: z.record(z.string(), z.unknown()),
  timeoutMs: z.number().int().positive().max(180_000),
});

async function execute(serverId: string, raw: PluginDeviceDataRequest) {
  const request = RequestSchema.parse(raw);
  const result = await executePhoneData(contextFor(serverId), request);
  usePhoneDataStore.getState().note({
    at: Date.now(),
    serverId,
    op: request.op,
    ...(request.agentTitle ? { agentTitle: request.agentTitle } : {}),
    ok: result.ok,
  });
  return result;
}

/** Nothing in a build without phone data. */
export function createDeviceData(serverId: string): PluginDeviceData | undefined {
  if (!phoneDataBuilt()) return undefined;
  return {
    deviceName: Constants.deviceName || "Phone",
    watchOffers(listener) {
      let last = "[]";
      const send = () => {
        const offers = offersFor(sharingFor(serverId), phoneDataSupport());
        // Compared by value: saving an unrelated choice must not drop a waiting request.
        const next = JSON.stringify(offers);
        if (next === last) return;
        last = next;
        listener(offers);
      };
      send();
      return usePhoneDataStore.subscribe(send);
    },
    execute: (request) => execute(serverId, request),
    Settings: function PhoneDataSettings() {
      return <PhoneDataSettingsSection serverId={serverId} />;
    },
  };
}
