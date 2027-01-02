import { Settings } from "react-native";

/** Written by the Focus filter in `ios-bot-calls/AmbleFocusFilter.swift`. */
export function isCallHeldByFocus(): boolean {
  const value: unknown = Settings.get("amble.focus.holdCalls");
  return value === true || value === 1;
}
