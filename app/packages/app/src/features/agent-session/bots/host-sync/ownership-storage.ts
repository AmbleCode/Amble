import { z } from "zod";
import AsyncStorage from "@/storage/legacy-key-storage";
import { getHostRuntimeStore } from "@/runtime/host-runtime";
import type { DotsRepository } from "../repository";
import { createBotsOwnership } from "./ownership";

const CLAIMS_KEY = "amble-bots-row-owners-v1";
const BACKUP_KEY = "amble-bots-before-ownership-v1";
const adoptedKey = (serverId: string) => `amble-bots-adopted-v1:${serverId}`;
const ClaimsSchema = z.array(z.tuple([z.string(), z.string()])).max(4096);

const claims = new Map<string, string>();
/** Saved computers that have kept Bots for this device. */
const keepers = new Set<string>();
let claimsLoaded: Promise<void> | null = null;
let saving: ReturnType<typeof setTimeout> | undefined;

const ownership = createBotsOwnership({
  computers: () =>
    getHostRuntimeStore()
      .getHosts()
      .map((host) => host.serverId)
      .filter((serverId) => keepers.has(serverId)),
  claims,
  onClaim() {
    clearTimeout(saving);
    saving = setTimeout(() => {
      void AsyncStorage.setItem(CLAIMS_KEY, JSON.stringify([...claims].slice(-4096)));
    }, 500);
  },
});

async function readClaims() {
  try {
    const raw = await AsyncStorage.getItem(CLAIMS_KEY);
    if (raw) for (const [key, owner] of ClaimsSchema.parse(JSON.parse(raw))) claims.set(key, owner);
  } catch {
    // Unreadable claims are rebuilt from what the rows themselves name.
  }
}

/** Every computer's ownership must be known before any computer's Bots are applied. */
export async function loadOwnership(syncRecordKey: (serverId: string) => string) {
  claimsLoaded ??= readClaims();
  await claimsLoaded;
  for (const { serverId } of getHostRuntimeStore().getHosts())
    if (!keepers.has(serverId) && (await AsyncStorage.getItem(syncRecordKey(serverId))) !== null)
      keepers.add(serverId);
}

/** The saved computer that speaks for a Bot's row on this device, when one does. */
export function claimedBotComputer(dotId: string): string | null {
  const owner = claims.get(`bots:${dotId}`);
  if (!owner) return null;
  const saved = getHostRuntimeStore().getHosts();
  return saved.some((host) => host.serverId === owner) ? owner : null;
}

export function ownerFor(serverId: string) {
  keepers.add(serverId);
  return ownership(serverId);
}

export function adoptionPorts(serverId: string, repository: DotsRepository) {
  return {
    needed: async () => (await AsyncStorage.getItem(adoptedKey(serverId))) === null,
    /** One copy of this device's Bots from before computers owned their rows. */
    async backup() {
      await repository.flush();
      if (repository.getSnapshot().status !== "saved") throw new Error("DOTS_SAVE_REQUIRED");
      if ((await AsyncStorage.getItem(BACKUP_KEY)) === null)
        await AsyncStorage.setItem(BACKUP_KEY, JSON.stringify(repository.getSnapshot().data));
    },
    done: () => AsyncStorage.setItem(adoptedKey(serverId), "1"),
  };
}
