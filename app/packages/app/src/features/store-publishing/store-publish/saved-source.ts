import AsyncStorage from "@/storage/legacy-key-storage";
import type { SavedPublishSource } from "./publish-model";

function storageKey(serverId: string, cwd: string): string {
  return `amble-publish-source-v1:${JSON.stringify([serverId, cwd])}`;
}

export async function loadSavedPublishSource(
  serverId: string,
  cwd: string,
): Promise<SavedPublishSource | null> {
  try {
    const raw = await AsyncStorage.getItem(storageKey(serverId, cwd));
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return null;
    const sourceChoice = Reflect.get(value, "sourceChoice");
    const branch = Reflect.get(value, "branch");
    if (sourceChoice !== "current-tree" && sourceChoice !== "branch") return null;
    if (branch !== null && (typeof branch !== "string" || !branch || branch.length > 255))
      return null;
    return { sourceChoice, branch };
  } catch {
    return null;
  }
}

export async function savePublishSource(
  serverId: string,
  cwd: string,
  source: SavedPublishSource,
): Promise<void> {
  try {
    await AsyncStorage.setItem(storageKey(serverId, cwd), JSON.stringify(source));
  } catch {
    // The current choice still works for this session when local storage is unavailable.
  }
}
