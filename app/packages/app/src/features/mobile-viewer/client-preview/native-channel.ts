import { openNativeChannel } from "@/utils/native-encrypted-relay";

export {
  openNativeChannel,
  exchange,
  nativeRequest,
  nativeRequestWithRoute,
  type NativeChannel,
} from "@/utils/native-encrypted-relay";

/** Native clients keep their existing pinned native transport. */
export function nativeSimulatorChannelOpener(_options: unknown) {
  return openNativeChannel;
}
