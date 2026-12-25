import type {
  ElevatedDeviceKeyStore,
  ElevatedServicePins,
} from "@getpaseo/protocol/desktop-elevated-device";
import type { DesktopElevatedViewerBridge } from "@/desktop/host";

/**
 * The renderer's `ElevatedDeviceKeyStore`, answered by the desktop main process.
 * Every answer is checked for the exact shape it must have, so a bridge that
 * returned anything else (and certainly anything longer, such as a private key)
 * fails the session instead of being passed on.
 */

const bytes = (value: unknown, length: number, point = false): Uint8Array => {
  const out = value instanceof Uint8Array ? new Uint8Array(value) : null;
  if (!out || out.length !== length || (point && out[0] !== 4))
    throw new Error("ELEVATED_VIEWER_BAD_ANSWER");
  return out;
};

export function createDesktopElevatedKeyStore(bridge: DesktopElevatedViewerBridge): {
  store: ElevatedDeviceKeyStore;
  pins: ElevatedServicePins;
} {
  return {
    store: {
      getPublicKey: async () => bytes(await bridge.publicKey(), 65, true),
      newEphemeral: async () => bytes(await bridge.newEphemeral(), 65, true),
      signTranscript: async (transcript) =>
        bytes(await bridge.signTranscript(new Uint8Array(transcript)), 64),
      ecdh: async (own, peer) =>
        bytes(await bridge.ecdh(new Uint8Array(own), new Uint8Array(peer)), 32),
    },
    pins: {
      get: async (computerId) => {
        const pin = await bridge.getPin(computerId);
        return pin === null || pin === undefined ? null : bytes(pin, 65, true);
      },
      set: (computerId, serviceKey) => bridge.setPin(computerId, new Uint8Array(serviceKey)),
    },
  };
}
