import type { PluginClientContext, PluginDeviceData } from "@lyre/plugin/client";
import { answer, share } from "../shared/contracts";

/**
 * Offers this computer what the person shares with it and answers its requests. Nothing is
 * subscribed while they share nothing.
 */
export function shareWithComputer(
  client: Pick<PluginClientContext, "subscribe" | "rpc">,
  deviceData: PluginDeviceData,
  instance: string,
): () => void {
  let release: (() => void) | undefined;
  const stop = deviceData.watchOffers((offers) => {
    release?.();
    release = undefined;
    if (offers.length === 0) return;
    release = client.subscribe(
      share,
      { instance, deviceName: deviceData.deviceName.slice(0, 80) || "Phone", offers },
      (request) => {
        void deviceData
          .execute(request)
          .then((result) => client.rpc(answer, result))
          .catch((error) => console.warn("[PhoneData] Could not answer a request", error));
      },
    );
  });
  return () => {
    stop();
    release?.();
  };
}
