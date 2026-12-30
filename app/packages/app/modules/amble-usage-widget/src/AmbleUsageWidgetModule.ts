import { requireOptionalNativeModule } from "expo-modules-core";

/** Absent on Android, in Expo Go and in browsers; iOS needs LYRE_WIDGETS=1 at prebuild. */
export default requireOptionalNativeModule<{
  reload(): Promise<void>;
  /** Absent in binaries built before the Needs you widget. */
  reloadNeedsYou?(): Promise<void>;
}>("AmbleUsageWidget");
