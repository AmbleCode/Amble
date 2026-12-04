// The shared screens the new Bots layout shows, by the place they fill. A place with no screen
// yet shows its own empty state.
import type { ComponentType } from "react";
import type { SharedView } from "../kit/compat/expo-router/locations";
import Bots from "../upstream/base/mobile/app/(tabs)/(bots)/bots";

export const SHARED_SCREENS: Partial<Record<SharedView, ComponentType>> = {
  bots: Bots,
};
