import { createSigningIdentity, identityFromSeed } from "@getpaseo/relay/e2ee";
export { identityRequest } from "./request";
const LEGACY_DATABASE = "lyre-client-identity-v1";

/**
 * COMPAT(lyreStorageKeys): added 2026-11-21, remove after 2027-05-16. Before the rename the web
 * installation seed lived in the `lyre-client-identity-v1` database; reading only the renamed
 * database made every upgraded browser a new device. The old database is only read, never created
 * or deleted; its seed is copied into the current database when that one has none.
 */
async function legacyInstallationSeed(): Promise<string | undefined> {
  try {
    const request = indexedDB.open(LEGACY_DATABASE);
    const database = await new Promise<IDBDatabase | undefined>((resolve) => {
      // A database that did not exist is being created: abort so no empty database is left behind.
      request.addEventListener("upgradeneeded", () => request.transaction?.abort());
      request.addEventListener("success", () => resolve(request.result));
      request.addEventListener("error", () => resolve(undefined));
    });
    if (!database) return undefined;
    try {
      if (!database.objectStoreNames.contains("identity")) return undefined;
      return await new Promise<string | undefined>((resolve) => {
        const get = database
          .transaction("identity", "readonly")
          .objectStore("identity")
          .get("installation");
        get.addEventListener("success", () =>
          resolve(typeof get.result === "string" ? get.result : undefined),
        );
        get.addEventListener("error", () => resolve(undefined));
      });
    } finally {
      database.close();
    }
  } catch {
    return undefined;
  }
}

/** Trusted Amble-origin storage only; generated app frames have separate origins. */
export async function installationIdentity() {
  try {
    const legacySeed = await legacyInstallationSeed();
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open("amble-client-identity-v1", 1);
      request.addEventListener("upgradeneeded", () => request.result.createObjectStore("identity"));
      request.addEventListener("success", () => resolve(request.result));
      request.addEventListener("error", () => reject(new Error()));
    });
    try {
      const candidate = (() => {
        if (legacySeed !== undefined) {
          try {
            return identityFromSeed(legacySeed);
          } catch {
            // An unreadable old seed is ignored; a new identity is created as before.
          }
        }
        return createSigningIdentity();
      })();
      return await new Promise<ReturnType<typeof identityFromSeed>>((resolve, reject) => {
        const transaction = database.transaction("identity", "readwrite"),
          store = transaction.objectStore("identity");
        const request = store.get("installation");
        let key: ReturnType<typeof identityFromSeed>;
        request.addEventListener("success", () => {
          try {
            key = request.result === undefined ? candidate : identityFromSeed(request.result);
            if (request.result === undefined) store.put(key.seed, "installation");
          } catch {
            transaction.abort();
          }
        });
        transaction.addEventListener("complete", () => resolve(key));
        transaction.addEventListener("error", () => reject(new Error()));
        transaction.addEventListener("abort", () => reject(new Error()));
      });
    } finally {
      database.close();
    }
  } catch {
    throw new Error("PAIRING_IDENTITY_STORAGE_UNAVAILABLE");
  }
}
