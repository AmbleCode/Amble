import Constants from "expo-constants";
import { getRandomBytes } from "expo-crypto";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

// The names are a contract with the native readers: NotificationSealedPush.swift queries the
// Keychain for them and NotificationPushKeys.kt reads expo-secure-store's Android record.
const SERVICE = "amble-push";
const ITEM = "amble-push-keys";

/** Only a build that ships the notification code can open a sealed push. */
export const pushEncryptionSupported =
  Constants.expoConfig?.extra?.ambleEncryptedPushEnabled === true;

function options(): SecureStore.SecureStoreOptions {
  const bundle = Constants.expoConfig?.ios?.bundleIdentifier;
  return {
    keychainService: SERVICE,
    // Readable by the notification extension while locked, and never copied to another phone.
    keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY,
    ...(Platform.OS === "ios" && bundle ? { accessGroup: `group.${bundle}` } : {}),
  };
}

export async function readStoredPushKeyRing(): Promise<string | null> {
  return SecureStore.getItemAsync(ITEM, options());
}

export async function writeStoredPushKeyRing(value: string): Promise<void> {
  await SecureStore.setItemAsync(ITEM, value, options());
}

export function randomBytes(count: number): Uint8Array {
  return getRandomBytes(count);
}
