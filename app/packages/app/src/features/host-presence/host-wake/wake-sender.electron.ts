import { isHostWakeEnabled } from "./build-policy";
import { getDesktopHost } from "@/desktop/host";
import {
  GLOBAL_WAKE_BROADCAST,
  sendFailed,
  throwIfAborted,
  unavailable,
  validWakeTargets,
  type WakeSender,
} from "./sender-base";

/**
 * Electron sender. The Node main process owns the UDP socket and exposes it as
 * an optional `network.sendWake` bridge method; the renderer cannot open a
 * datagram socket itself, so a build without the bridge reports a typed
 * `WAKE_UNAVAILABLE`. Unlike the native module, the desktop socket also accepts
 * the global broadcast, which is added after the cached subnet targets.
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
          await sendWake(target.mac, target.broadcast);
          sent += 1;
        } catch {
          // Keep going; only a total failure is a typed denial.
        }
      }
      try {
        await sendWake(valid[0]!.mac, GLOBAL_WAKE_BROADCAST);
        sent += 1;
      } catch {
        // The global broadcast is best-effort and never fails the whole wake.
      }
      if (sent === 0) throw sendFailed();
      return sent;
    },
  };
}
