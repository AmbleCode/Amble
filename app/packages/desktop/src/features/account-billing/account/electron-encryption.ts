import type { SafeStorage } from "electron";
import type { AccountEncryption } from "./storage.js";

/** Construct after readiness. Never fall back to plaintext or replace an OS key. */
export function createAccountEncryption(
  storage: SafeStorage,
  platform: NodeJS.Platform = process.platform,
): AccountEncryption {
  if (platform === "darwin") {
    return {
      isEncryptionAvailable: () => storage.isAsyncEncryptionAvailable(),
      getSelectedStorageBackend: () => "os",
      encryptString: (value) => storage.encryptStringAsync(value),
      decryptString: async (value) => (await storage.decryptStringAsync(value)).result,
    };
  }
  // Retain the existing Windows protection and Linux basic_text denial.
  return {
    isEncryptionAvailable: () => storage.isEncryptionAvailable(),
    getSelectedStorageBackend: () =>
      platform === "linux" ? storage.getSelectedStorageBackend() : "os",
    encryptString: (value) => storage.encryptString(value),
    decryptString: (value) => storage.decryptString(value),
  };
}
