import * as SecureStore from "expo-secure-store";
import { sha256 } from "@noble/hashes/sha2.js";
import { setElevatedSubtle } from "@getpaseo/protocol/desktop-elevated-crypto";
import type {
  ElevatedDeviceKeyStore,
  ElevatedServicePins,
} from "@getpaseo/protocol/desktop-elevated-device";
import {
  createPhoneElevatedDeviceKeyStore,
  fromHex,
  newPhoneIdentitySecret,
  phoneElevatedSubtle,
  toHex,
} from "./elevated-phone-crypto";

/**
 * A phone's elevated input identity and the computers it has approved, kept in
 * the Keychain (iOS) or Keystore-encrypted storage (Android). Neither is copied
 * to another phone by a backup. The app process can read the identity while the
 * phone is unlocked: it is not held inside secure hardware.
 */
const OPTIONS: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};
const IDENTITY = "amble.elevated-input.identity";
const pinName = (computerId: string) =>
  `amble.elevated-input.pin.${toHex(sha256(new TextEncoder().encode(computerId)))}`;

let loading: Promise<Uint8Array> | null = null;

async function loadIdentity(): Promise<Uint8Array> {
  const saved = await SecureStore.getItemAsync(IDENTITY, OPTIONS);
  const known = saved === null ? null : fromHex(saved, 32);
  if (known) return known;
  const secret = newPhoneIdentitySecret();
  await SecureStore.setItemAsync(IDENTITY, toHex(secret), OPTIONS);
  return secret;
}

const identity = () =>
  (loading ??= loadIdentity().catch((error: unknown) => {
    loading = null;
    throw error;
  }));

export function createPhoneElevatedKeys(): {
  store: ElevatedDeviceKeyStore;
  pins: ElevatedServicePins;
} {
  setElevatedSubtle(phoneElevatedSubtle);
  return {
    store: createPhoneElevatedDeviceKeyStore(identity),
    pins: {
      get: async (computerId) => {
        const saved = await SecureStore.getItemAsync(pinName(computerId), OPTIONS);
        return saved === null ? null : fromHex(saved, 65);
      },
      set: (computerId, serviceKey) =>
        SecureStore.setItemAsync(pinName(computerId), toHex(serviceKey), OPTIONS),
    },
  };
}
