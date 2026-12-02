import { existsSync, readFileSync, writeFileSync, renameSync } from "node:fs";
import path from "node:path";
import { createSigningIdentity, identityFromSeed } from "@getpaseo/relay/e2ee";
/** Main-process only; neither private key nor arbitrary signing is exposed over IPC. */
export async function installationIdentity() {
  try {
    const { app, safeStorage } = await import("electron");
    if (
      !safeStorage.isEncryptionAvailable() ||
      (process.platform === "linux" && safeStorage.getSelectedStorageBackend() === "basic_text")
    )
      throw new Error();
    const file = path.join(app.getPath("userData"), "client-signing-identity.v1.enc");
    if (existsSync(file)) return identityFromSeed(safeStorage.decryptString(readFileSync(file)));
    const key = createSigningIdentity(),
      temporary = file + ".tmp";
    writeFileSync(temporary, safeStorage.encryptString(key.seed), { mode: 0o600 });
    renameSync(temporary, file);
    if (safeStorage.decryptString(readFileSync(file)) !== key.seed) throw new Error();
    return key;
  } catch {
    throw new Error("PAIRING_IDENTITY_STORAGE_UNAVAILABLE");
  }
}
