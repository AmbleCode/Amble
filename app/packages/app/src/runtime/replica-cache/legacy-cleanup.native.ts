// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import * as SQLite from "expo-sqlite";
import AsyncStorage from "@/storage/legacy-key-storage";

const LEGACY_STORAGE_KEY = "@paseo:replica-cache";
// The row store under its earlier name. It is a downloaded copy, and chat content must not stay
// behind after signing out or removing a computer.
const LEGACY_DATABASE_NAME = "paseo-replica-row-store.db";

export async function clearLegacyReplicaCache(): Promise<void> {
  await Promise.all([
    AsyncStorage.removeItem(LEGACY_STORAGE_KEY),
    // Fails when there is no such database, which is the state wanted.
    SQLite.deleteDatabaseAsync(LEGACY_DATABASE_NAME).catch(() => undefined),
  ]);
}
