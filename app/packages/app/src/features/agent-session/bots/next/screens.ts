// The shared screens the new Bots layout shows, by the place they fill. A place with no screen
// yet shows its own empty state.
import type { ComponentType } from "react";
import type { SharedView } from "../kit/compat/expo-router/locations";
import Bots from "../upstream/base/mobile/app/(tabs)/(bots)/bots";
import Routine from "../upstream/base/mobile/app/routine";
import Routines from "../upstream/base/mobile/app/routines";
import Notifications from "../upstream/base/mobile/app/(tabs)/(notifications)/notifications";

export const SHARED_SCREENS: Partial<Record<SharedView, ComponentType>> = {
  bots: Bots,
  // Needs you: what the person's Bots asked to do and asked them, answered in place.
  notifications: Notifications,
  // Every routine the Bots start by themselves, and one routine's page. Their form is Amble's own
  // schedule form (see `routines.tsx`).
  routines: Routines,
  routine: Routine,
};
