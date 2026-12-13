/**
 * Watches the saved places that have a rule, and reminds the person when one is crossed.
 *
 * The reminder opens a new chat with the rule's words in the composer. It never sends them:
 * the person does.
 * Includes MIT-licensed work, Copyright (c) 2026 kaishi00. See legal/third-party-notices.txt.
 */
import type * as LocationModule from "expo-location";
import type * as TaskModule from "expo-task-manager";
import * as Notifications from "expo-notifications";
import { phoneDataSupport } from "./build";
import { usePhoneDataStore, sharingFor } from "./store";

const TASK = "amble-phone-places";

const locationKit = () => require("expo-location") as typeof LocationModule;
const taskKit = () => require("expo-task-manager") as typeof TaskModule;

async function hydrated() {
  if (!usePhoneDataStore.persist.hasHydrated()) await usePhoneDataStore.persist.rehydrate();
  return usePhoneDataStore.getState();
}

/** Must run while the bundle loads: the system may start Amble just to deliver a crossing. */
export function definePlaceTask(): void {
  if (!phoneDataSupport().placeRules) return;
  taskKit().defineTask<{ eventType: number; region: { identifier?: string } }>(
    TASK,
    async ({ data, error }) => {
      if (error || !data) return;
      const { places, rules } = await hydrated();
      const location = locationKit();
      const event = data.eventType === location.GeofencingEventType.Enter ? "arrive" : "leave";
      const place = places.find((entry) => entry.id === data.region.identifier);
      if (!place) return;
      for (const rule of rules) {
        if (rule.placeId !== place.id || rule.event !== event) continue;
        if (!sharingFor(rule.serverId).placeRules) continue;
        await Notifications.scheduleNotificationAsync({
          content: { title: place.name, body: rule.message, data: { amblePlaceRule: rule.id } },
          trigger: null,
        });
      }
    },
  );
}

/** Asks for "always" location, which region monitoring needs. */
export async function allowPlaceMonitoring(): Promise<boolean> {
  const location = locationKit();
  if (!(await location.requestForegroundPermissionsAsync()).granted) return false;
  if (!(await location.requestBackgroundPermissionsAsync()).granted) return false;
  return (await Notifications.requestPermissionsAsync()).granted;
}

/** Monitors exactly the places that have a rule for a computer still sharing place rules. */
export async function syncPlaceMonitoring(): Promise<void> {
  if (!phoneDataSupport().placeRules) return;
  const { places, rules, watching, setWatching } = await hydrated();
  const active = rules.filter((rule) => sharingFor(rule.serverId).placeRules);
  const regions = places.flatMap((place) => {
    const here = active.filter((rule) => rule.placeId === place.id);
    if (here.length === 0) return [];
    return [
      {
        identifier: place.id,
        latitude: place.latitude,
        longitude: place.longitude,
        radius: place.radius,
        notifyOnEnter: here.some((rule) => rule.event === "arrive"),
        notifyOnExit: here.some((rule) => rule.event === "leave"),
      },
    ];
  });
  // Location is not touched at all until there is a rule to watch.
  if (regions.length === 0 && !watching) return;
  const location = locationKit();
  if (regions.length > 0) {
    if (!(await location.getBackgroundPermissionsAsync()).granted) {
      throw new Error("Location is not allowed in the background.");
    }
    await location.startGeofencingAsync(TASK, regions);
    setWatching(true);
  } else {
    if (await location.hasStartedGeofencingAsync(TASK)) await location.stopGeofencingAsync(TASK);
    setWatching(false);
  }
}
