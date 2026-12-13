import Constants from "expo-constants";
import { Platform } from "react-native";
import { NO_SUPPORT, type PhoneDataSupport } from "./settings";

const extra = (): Record<string, unknown> => Constants.expoConfig?.extra ?? {};

/** Set only by a build made with `LYRE_PHONE_DATA=1`; a normal build has none of this. */
export function phoneDataBuilt(): boolean {
  return (
    (Platform.OS === "ios" || Platform.OS === "android") && extra().amblePhoneDataEnabled === true
  );
}

export function phoneDataSupport(): PhoneDataSupport {
  if (!phoneDataBuilt()) return NO_SUPPORT;
  const ios = Platform.OS === "ios";
  return {
    calendar: true,
    // Android has no system reminders for another app to read.
    reminders: ios,
    contacts: true,
    photos: true,
    location: true,
    placeRules: extra().amblePhonePlaceRulesEnabled === true,
    // Android sets alarms through the clock app but cannot list or cancel them.
    alarms: Platform.OS === "android",
    focus: false,
    shortcuts: ios,
    health: ios && extra().amblePhoneHealthEnabled === true,
  };
}
