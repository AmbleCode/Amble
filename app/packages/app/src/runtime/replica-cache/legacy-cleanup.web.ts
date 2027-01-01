// Modified by Amble Contributors. See app/MODIFICATIONS.md.
// The blob cache, and the row store under its earlier name. Both are downloaded copies, and chat
// content must not stay behind after signing out or removing a computer.
const LEGACY_DATABASE_NAMES = ["paseo-replica-cache", "paseo-replica-row-store"];

export async function clearLegacyReplicaCache(): Promise<void> {
  await Promise.all(LEGACY_DATABASE_NAMES.map(deleteDatabase));
}

function deleteDatabase(name: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.addEventListener("success", () => resolve());
    request.addEventListener("error", () =>
      reject(request.error ?? new Error("Failed to delete legacy replica cache")),
    );
    request.addEventListener("blocked", () =>
      reject(new Error("Legacy replica cache deletion was blocked")),
    );
  });
}
