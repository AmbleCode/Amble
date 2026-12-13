import type { PluginDeviceDataOffer } from "@getpaseo/plugin/client";
import type { PhoneDataKind } from "./operations";

/** How much of one kind the person shares: nothing, reading, or reading and asking for changes. */
export type ShareLevel = "off" | "read" | "change";

export const HEALTH_CATEGORIES = ["activity", "heart", "sleep", "workouts", "body"] as const;
export type HealthCategory = (typeof HEALTH_CATEGORIES)[number];

/** What one phone shares with one computer. Everything starts off. */
export interface PhoneDataSharing {
  calendar: ShareLevel;
  reminders: ShareLevel;
  contacts: ShareLevel;
  photos: boolean;
  location: boolean;
  placeRules: boolean;
  alarms: boolean;
  focus: boolean;
  shortcuts: boolean;
  askAboutScreen?: boolean;
  health: HealthCategory[];
  /** New events, reminders, alarms and timers go in without asking. */
  addWithoutAsking: boolean;
  /** Listed Shortcuts run without asking while Amble is on screen. */
  runWithoutAsking: boolean;
}

export const NOTHING_SHARED: PhoneDataSharing = {
  calendar: "off",
  reminders: "off",
  contacts: "off",
  photos: false,
  location: false,
  placeRules: false,
  alarms: false,
  focus: false,
  shortcuts: false,
  health: [],
  addWithoutAsking: false,
  runWithoutAsking: false,
};

/** What this build on this platform can do at all. */
export type PhoneDataSupport = Readonly<Record<PhoneDataKind, boolean>>;

export const NO_SUPPORT: PhoneDataSupport = {
  calendar: false,
  reminders: false,
  contacts: false,
  photos: false,
  location: false,
  placeRules: false,
  alarms: false,
  focus: false,
  shortcuts: false,
  health: false,
};

export function shareLevel(sharing: PhoneDataSharing, kind: PhoneDataKind): ShareLevel {
  switch (kind) {
    case "calendar":
    case "reminders":
    case "contacts":
      return sharing[kind];
    case "health":
      return sharing.health.length > 0 ? "read" : "off";
    case "focus":
      return sharing.focus ? "read" : "off";
    // A photo, a rule, an alarm and a Shortcut run are each confirmed on the phone, so turning
    // the kind on allows asking.
    case "photos":
    case "placeRules":
    case "alarms":
    case "shortcuts":
      return sharing[kind] ? "change" : "off";
    case "location":
      return sharing.location ? "read" : "off";
  }
}

/** What the phone tells a computer it shares: only what is on and this phone can do. */
export function offersFor(
  sharing: PhoneDataSharing,
  support: PhoneDataSupport,
): PluginDeviceDataOffer[] {
  return (Object.keys(support) as PhoneDataKind[]).flatMap((kind) => {
    const level = shareLevel(sharing, kind);
    return support[kind] && level !== "off" ? [{ kind, write: level === "change" }] : [];
  });
}
