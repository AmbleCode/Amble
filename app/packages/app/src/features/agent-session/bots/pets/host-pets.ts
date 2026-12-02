import AsyncStorage from "@react-native-async-storage/async-storage";
import { createHostPetsStore, type HostPetsDependencies } from "./host-pets-store";
import { useCustomPetsStore } from "./custom-pets-store";
import { createPetSheetUrl, revokePetSheetUrl } from "./pet-sheet-blobs";

const syncedKey = (serverId: string) => `amble-bot-pets-synced-v1:${serverId}`;
const CHUNK = 0x8000;

async function encode(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = "";
  for (let at = 0; at < bytes.length; at += CHUNK)
    binary += String.fromCharCode(...bytes.subarray(at, at + CHUNK));
  return btoa(binary);
}

function decode(base64: string, mime: string): Blob {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let at = 0; at < binary.length; at += 1) bytes[at] = binary.charCodeAt(at);
  return new Blob([bytes], { type: mime });
}

export const browserHostPetsDependencies: HostPetsDependencies = {
  local: {
    list: () => useCustomPetsStore.getState().blobs(),
    removeLocal: (id) => useCustomPetsStore.getState().remove(id),
    saveLocal: (record, blob) => useCustomPetsStore.getState().saveFetched(record, blob),
  },
  encode,
  decode,
  createUrl: createPetSheetUrl,
  revokeUrl: revokePetSheetUrl,
  async loadSynced(serverId) {
    try {
      const raw = await AsyncStorage.getItem(syncedKey(serverId));
      const parsed: unknown = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((id) => typeof id === "string") : [];
    } catch {
      return [];
    }
  },
  async saveSynced(serverId, ids) {
    await AsyncStorage.setItem(syncedKey(serverId), JSON.stringify(ids));
  },
};

/** The pets held by this person's computers. Reads nothing until a host is attached. */
export const useHostPetsStore = createHostPetsStore(browserHostPetsDependencies);
