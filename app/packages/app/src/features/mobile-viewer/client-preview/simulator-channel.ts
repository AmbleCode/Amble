import { PreviewOfferSchema } from "@getpaseo/protocol/client-preview";
import { attachNativeVideo } from "./native-video-binding";
import { nativeSimulatorChannelOpener } from "./native-channel";
import {
  createNativeSimulatorChannel as createChannel,
  type NativeSimulatorChannelOptions as ChannelOptions,
} from "@getpaseo/client/native-preview";
export { NativeSimulatorChannelError } from "@getpaseo/client/native-preview";
export type PreviewRouteName = "local" | "lan" | "overlay" | "relay";
export type NativeSimulatorChannel =
  import("@getpaseo/client/native-preview").NativeSimulatorChannel & {
    readonly inactivityRoute?: "local" | "relay";
    readonly route?: PreviewRouteName;
    /** Whether a route preferred over `route` answers now; a reconnect then takes it. */
    probeRoute?(): Promise<boolean>;
    readonly videoStream?: MediaStream | null;
    onVideoStream?(listener: (stream: MediaStream | null) => void): () => void;
  };
export type NativeSimulatorChannelOptions = Omit<ChannelOptions, "openChannel"> & {
  /** Saved app-only device context; used only by the web transport composition. */
  browserDeviceId?: string;
  openChannel?: ChannelOptions["openChannel"];
  /** Explicit experimental paid-native-media retry; default off. */
  enableVideoRelayRetry?: boolean;
};
export async function createNativeSimulatorChannel(
  options: NativeSimulatorChannelOptions,
): Promise<NativeSimulatorChannel> {
  let inactivityRoute: "local" | "relay" | undefined;
  const open = options.openChannel ?? nativeSimulatorChannelOpener(options);
  const channel = await createChannel({
    ...options,
    openChannel: async (...args) => {
      const transport = await open(...args);
      // Only the authenticated selected offer is proof. Custom/old adapters may
      // omit it; requested offers and media transport labels are not substitutes.
      const selected =
        "selectedOffer" in transport
          ? PreviewOfferSchema.safeParse(transport.selectedOffer)
          : undefined;
      if (selected?.success) inactivityRoute = "version" in selected.data ? "local" : "relay";
      return transport;
    },
  });
  return Object.assign(
    await attachNativeVideo(channel, options.signal, options.enableVideoRelayRetry === true),
    { inactivityRoute },
  );
}
