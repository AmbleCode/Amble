import AsyncStorage from "@react-native-async-storage/async-storage";
import { Directory, File, Paths } from "expo-file-system";
import { createHostPetsStore, type HostPetsDependencies } from "./host-pets-store";

// Phones and tablets do not import sheets themselves: they download the ones the person's
// computers hold (songPets "get") into the app cache and draw from those files.
const syncedKey = (serverId: string) => `amble-bot-pets-synced-v1:${serverId}`;

function cacheDirectory(): Directory {
  const directory = new Directory(Paths.cache, "amble-bot-pets");
  if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
  return directory;
}

function decodeBase64(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let at = 0; at < binary.length; at += 1) bytes[at] = binary.charCodeAt(at);
  return bytes;
}

const unsupported = () => {
  throw new Error("Importing pets is not available on this device.");
};

export const nativeHostPetsDependencies: HostPetsDependencies = {
  local: { list: async () => [], removeLocal: async () => undefined },
  encode: async () => unsupported(),
  decode: () => unsupported(),
  createUrl: () => unsupported(),
  revokeUrl(url) {
    try {
      const file = new File(url);
      if (file.exists) file.delete();
    } catch {
      /* Already gone. */
    }
  },
  materialize(base64, mime, key) {
    const safe = key.replace(/[^A-Za-z0-9-]/g, "_");
    const file = new File(cacheDirectory(), `${safe}.${mime === "image/png" ? "png" : "webp"}`);
    file.create({ overwrite: true, intermediates: true });
    file.write(decodeBase64(base64));
    return file.uri;
  },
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
export const useHostPetsStore = createHostPetsStore(nativeHostPetsDependencies);
