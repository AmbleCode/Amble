// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import AsyncStorage from "@/storage/legacy-key-storage";

const LEGACY_STORAGE_KEY = "@paseo:replica-cache";

export async function clearLegacyReplicaCache(): Promise<void> {
  await AsyncStorage.removeItem(LEGACY_STORAGE_KEY);
}
