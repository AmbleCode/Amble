import { requireOptionalNativeModule } from "expo-modules-core";

/** Native client Wake-on-LAN sender. Absent in Expo Go and plain browsers. */
export default requireOptionalNativeModule<{
  send(mac: string, broadcast: string): Promise<void>;
}>("AmbleWake");
