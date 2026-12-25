import { requireOptionalNativeModule } from "expo-modules-core";

/** Absent on Android, in Expo Go and in browsers; iOS needs AMBLE_WIDGETS=1 at prebuild. */
export default requireOptionalNativeModule<{
  reload(): Promise<void>;
}>("AmbleUsageWidget");
