import { requireOptionalNativeModule } from "expo-modules-core";

/** Absent on Android, in Expo Go and in browsers. */
export default requireOptionalNativeModule<{
  start(
    title: string,
    link: string,
    staleLabel: string,
    phase: string,
    label: string,
  ): Promise<boolean>;
  update(phase: string, label: string): Promise<void>;
  end(phase: string, label: string): Promise<void>;
  endAll(): Promise<void>;
}>("AmbleLiveReply");
