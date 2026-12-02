import { create, type StoreApi, type UseBoundStore } from "zustand";
import type { SongPetEntry, SongPetsRequest, SongPetsResult } from "@getpaseo/protocol/song-pets";
import type { CustomPetRecord } from "./custom-pets";

// COMPAT(songPetLibrary): imported pets live on the person's own computers (hosts) that advertise
// `features.songPetLibrary`, so every device paired with that computer sees the same pets. A
// host without the flag is never attached; its pets stay on the importing device as before.

/** The one host call this store needs. */
export interface PetLibraryClient {
  songPets(request: SongPetsRequest): Promise<SongPetsResult>;
}

/** What this device already holds locally, which the library reconciles with each host. */
export interface LocalPetSource {
  list(): Promise<Array<{ record: CustomPetRecord; blob: Blob }>>;
  /** Drops a local copy that was removed on another device. */
  removeLocal(id: string): Promise<void>;
  /**
   * Keeps a pet a computer holds on this device too, so the Bot still has its character when that
   * computer is offline. Absent on devices that have no local pet storage (they use a cache).
   */
  saveLocal?(record: CustomPetRecord, blob: Blob): Promise<void>;
}

export interface HostPetsDependencies {
  local: LocalPetSource;
  encode(blob: Blob): Promise<string>;
  decode(base64: string, mime: string): Blob;
  createUrl(blob: Blob): string;
  revokeUrl(url: string): void;
  /**
   * Native devices have no Blob object URLs: they write the sheet to a cache file and return its
   * URI. When present it replaces decode + createUrl for fetched host sheets.
   */
  materialize?(base64: string, mime: string, key: string): string;
  loadSynced(serverId: string): Promise<readonly string[]>;
  saveSynced(serverId: string, ids: readonly string[]): Promise<void>;
}

interface HostLibrary {
  client: PetLibraryClient;
  entries: readonly SongPetEntry[];
  ready: boolean;
}

export interface HostPetsState {
  hosts: Readonly<Record<string, HostLibrary>>;
  /** Object URL of each fetched host sheet, with the revision it was fetched at. */
  sheets: Readonly<Record<string, { revision: string; url: string }>>;
  attach(serverId: string, client: PetLibraryClient): Promise<void>;
  detach(serverId: string): void;
  /** Reads a host's list and reconciles this device's imports with it. */
  refresh(serverId: string): Promise<void>;
  /** Fetches one sheet (once per revision) and returns its object URL, or null. */
  ensureSheet(id: string): Promise<string | null>;
  /** Copies a newly imported sheet to every attached host. */
  upload(record: CustomPetRecord, blob: Blob): Promise<void>;
  /** Removes a pet from every attached host. */
  removeEverywhere(id: string): Promise<void>;
}

export function mimeOfBlob(blob: Blob): "image/png" | "image/webp" {
  return blob.type === "image/png" ? "image/png" : "image/webp";
}

/** A store of the host libraries. Dependencies are injected so it can be tested. */
export function createHostPetsStore(
  deps: HostPetsDependencies,
): UseBoundStore<StoreApi<HostPetsState>> {
  const fetching = new Map<string, Promise<string | null>>();
  return create<HostPetsState>()((set, get) => {
    const patchHost = (serverId: string, patch: Partial<HostLibrary>) =>
      set((state) => {
        const host = state.hosts[serverId];
        return host ? { hosts: { ...state.hosts, [serverId]: { ...host, ...patch } } } : state;
      });
    const attached = () => Object.entries(get().hosts);
    async function put(client: PetLibraryClient, record: CustomPetRecord, blob: Blob) {
      await client.songPets({
        action: "put",
        id: record.id,
        name: record.name,
        mime: mimeOfBlob(blob),
        width: record.width,
        height: record.height,
        createdAt: record.createdAt,
        data: await deps.encode(blob),
      });
    }
    return {
      hosts: {},
      sheets: {},
      async attach(serverId, client) {
        set((state) => ({
          hosts: { ...state.hosts, [serverId]: { client, entries: [], ready: false } },
        }));
        await get().refresh(serverId);
      },
      detach(serverId) {
        set((state) => {
          const hosts = { ...state.hosts };
          delete hosts[serverId];
          return { hosts };
        });
      },
      async refresh(serverId) {
        const client = get().hosts[serverId]?.client;
        if (!client) return;
        let result: SongPetsResult;
        try {
          result = await client.songPets({ action: "list" });
        } catch {
          // Unreachable or denied: keep what we last knew; this device's pets are untouched.
          return;
        }
        if (result.type !== "list" || get().hosts[serverId]?.client !== client) return;
        patchHost(serverId, { entries: result.pets, ready: true });
        const onHost = new Set(result.pets.map((pet) => pet.id));
        const synced = new Set(await deps.loadSynced(serverId));
        const locals = await deps.local.list();
        const localIds = new Set(locals.map((entry) => entry.record.id));
        for (const { record, blob } of locals) {
          if (onHost.has(record.id)) {
            synced.add(record.id);
          } else if (synced.has(record.id)) {
            // It was on this host and is gone: removed from another device.
            await deps.local.removeLocal(record.id);
            synced.delete(record.id);
          } else {
            try {
              await put(client, record, blob);
              synced.add(record.id);
            } catch {
              // Retried the next time this host is attached.
            }
          }
        }
        // Pull down what only the computer holds (imported on another device), so every device keeps
        // the person's pets without needing that computer to be reachable.
        if (deps.local.saveLocal) {
          for (const pet of result.pets) {
            if (localIds.has(pet.id)) continue;
            if (get().hosts[serverId]?.client !== client) return;
            try {
              const got = await client.songPets({ action: "get", id: pet.id });
              if (got.type !== "pet" || got.pet.revision !== pet.revision) continue;
              await deps.local.saveLocal(
                {
                  id: pet.id,
                  name: pet.name,
                  createdAt: pet.createdAt,
                  width: pet.width,
                  height: pet.height,
                  bytes: pet.bytes,
                },
                deps.decode(got.data, got.pet.mime),
              );
              localIds.add(pet.id);
              synced.add(pet.id);
            } catch {
              // Retried the next time this host is attached; the sheet still loads on demand.
            }
          }
        }
        // Forget ids that are neither on the host nor here any more.
        for (const id of synced) if (!onHost.has(id) && !localIds.has(id)) synced.delete(id);
        await deps.saveSynced(serverId, [...synced]);
        if (get().hosts[serverId]?.client !== client) return;
        try {
          const after = await client.songPets({ action: "list" });
          if (after.type === "list") patchHost(serverId, { entries: after.pets });
        } catch {
          /* the first list stands */
        }
      },
      ensureSheet(id) {
        const entry = attached()
          .flatMap(([, host]) => host.entries)
          .find((pet) => pet.id === id);
        const have = get().sheets[id];
        if (!entry) return Promise.resolve(have?.url ?? null);
        if (have && have.revision === entry.revision) return Promise.resolve(have.url);
        const key = `${id}:${entry.revision}`;
        const pending = fetching.get(key);
        if (pending) return pending;
        const client = attached().find(([, host]) => host.entries.some((pet) => pet.id === id))?.[1]
          .client;
        const run = (async () => {
          if (!client) return null;
          try {
            const result = await client.songPets({ action: "get", id });
            if (result.type !== "pet" || result.pet.revision !== entry.revision) return null;
            const url = deps.materialize
              ? deps.materialize(result.data, result.pet.mime, `${id}-${result.pet.revision}`)
              : deps.createUrl(deps.decode(result.data, result.pet.mime));
            const old = get().sheets[id];
            if (old) deps.revokeUrl(old.url);
            set((state) => ({
              sheets: { ...state.sheets, [id]: { revision: result.pet.revision, url } },
            }));
            return url;
          } catch {
            return null;
          } finally {
            fetching.delete(key);
          }
        })();
        fetching.set(key, run);
        return run;
      },
      async upload(record, blob) {
        for (const [serverId, host] of attached()) {
          try {
            await put(host.client, record, blob);
            const synced = new Set(await deps.loadSynced(serverId));
            synced.add(record.id);
            await deps.saveSynced(serverId, [...synced]);
          } catch {
            /* Not synced yet: the next refresh uploads it. */
          }
          await get().refresh(serverId);
        }
      },
      async removeEverywhere(id) {
        for (const [serverId, host] of attached()) {
          try {
            await host.client.songPets({ action: "remove", id });
            const synced = new Set(await deps.loadSynced(serverId));
            synced.delete(id);
            await deps.saveSynced(serverId, [...synced]);
            patchHost(serverId, {
              entries: get().hosts[serverId]?.entries.filter((pet) => pet.id !== id) ?? [],
            });
          } catch {
            /* Left on that host (offline or denied); it is offered again until it is removed. */
          }
        }
        const old = get().sheets[id];
        if (old) {
          deps.revokeUrl(old.url);
          set((state) => {
            const sheets = { ...state.sheets };
            delete sheets[id];
            return { sheets };
          });
        }
      },
    };
  });
}
