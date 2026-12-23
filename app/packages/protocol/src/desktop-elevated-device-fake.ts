/** Test fakes for the viewing-device interfaces. Not for production use. */
import type { ElevatedDeviceKeyStore, ElevatedServicePins } from "./desktop-elevated-device.js";
import {
  createWebCryptoElevatedDeviceKeyStore,
  generateElevatedDeviceIdentity,
} from "./desktop-elevated-device-key-store.js";

export async function createFakeElevatedDeviceKeyStore(): Promise<ElevatedDeviceKeyStore> {
  return createWebCryptoElevatedDeviceKeyStore(await generateElevatedDeviceIdentity());
}

export function createFakeElevatedServicePins(): ElevatedServicePins & {
  entries: Map<string, Uint8Array>;
} {
  const entries = new Map<string, Uint8Array>();
  return {
    entries,
    get: (id) => Promise.resolve(entries.get(id)?.slice() ?? null),
    set: (id, key) => {
      entries.set(id, key.slice());
      return Promise.resolve();
    },
  };
}
