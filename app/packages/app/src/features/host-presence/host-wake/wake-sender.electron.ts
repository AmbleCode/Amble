import { isHostWakeEnabled } from "./build-policy";
import { getDesktopHost } from "@/desktop/host";
import { validWakeTargets, wakeTargetDestinations } from "./contract";
import { sendFailed, throwIfAborted, unavailable, type WakeSender } from "./sender-base";

/**
 * Electron sender. The Node main process owns the UDP sockets and expands each
 * target to the sending device's current interface broadcasts, the limited
 * broadcast, and the link-local IPv6 all-nodes multicast on each interface,
 * across the fixed wake ports. A build without the bridge reports a typed
 * `WAKE_UNAVAILABLE`. One target failing does not stop the others.
 */
export function createPlatformWakeSender(): WakeSender {
  return {
    async send(targets, signal): Promise<number> {
      if (!isHostWakeEnabled()) throw unavailable();
      const sendWake = getDesktopHost()?.network?.sendWake;
      if (!sendWake) throw unavailable();
      const valid = validWakeTargets(targets);
      if (valid.length === 0) throw sendFailed();
      let sent = 0;
      for (const target of valid) {
        throwIfAborted(signal);
        try {
          await sendWake(target.mac, wakeTargetDestinations(target));
          sent += 1;
        } catch {
          // Keep going; only a total failure is a typed denial.
        }
      }
      if (sent === 0) throw sendFailed();
      return sent;
    },
  };
}
