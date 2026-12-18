import { isHostWakeEnabled } from "./build-policy";
import { requireOptionalNativeModule } from "expo-modules-core";
import { validWakeTargets, wakeTargetDestinations } from "./contract";
import { sendFailed, throwIfAborted, unavailable, type WakeSender } from "./sender-base";

interface AmbleWakeNative {
  send(mac: string, destinations: readonly string[]): Promise<void>;
}

/**
 * Native client sender. Loops the cached adapter targets through the locally
 * linked `AmbleWake` module, which validates each destination, fans out to the
 * sending device's current interface broadcasts and the fixed wake ports, and
 * reports success once at least one datagram went out. Expo Go (and any build
 * without the module) has no native sender and reports a typed `WAKE_UNAVAILABLE`;
 * one target failing does not stop the others, and only a total failure is
 * `WAKE_SEND_FAILED`.
 */
export function createPlatformWakeSender(
  native: AmbleWakeNative | null = requireOptionalNativeModule<AmbleWakeNative>("AmbleWake"),
): WakeSender {
  return {
    async send(targets, signal): Promise<number> {
      if (!isHostWakeEnabled()) throw unavailable();
      if (!native) throw unavailable();
      const valid = validWakeTargets(targets);
      if (valid.length === 0) throw sendFailed();
      let sent = 0;
      for (const target of valid) {
        throwIfAborted(signal);
        try {
          await native.send(target.mac, wakeTargetDestinations(target));
          sent += 1;
        } catch {
          // Private native detail is dropped; the attempt continues for the rest.
        }
      }
      if (sent === 0) throw sendFailed();
      return sent;
    },
  };
}
