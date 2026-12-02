import { create, type StoreApi, type UseBoundStore } from "zustand";
import { createPetSheetUrl, revokePetSheetUrl } from "./pet-sheet-blobs";
import {
  checkSheetDimensions,
  checkSheetFile,
  cleanName,
  customChoiceId,
  MAX_CUSTOM_PETS,
  newCustomId,
  type CustomPetRecord,
  type SheetProblem,
} from "./custom-pets";
import {
  createIndexedDbStorage,
  indexedDbAvailable,
  type CustomPetStorage,
} from "./custom-pet-storage";

export interface CustomPetsState {
  pets: readonly CustomPetRecord[];
  /** Object URL of each stored sheet, by pet id; present once the sheet has been read. */
  urls: Readonly<Record<string, string>>;
  loaded: boolean;
  load(): Promise<void>;
  importSheet(input: { file: File; name: string }): Promise<ImportResult>;
  remove(id: string): Promise<void>;
  /** Swaps one stored sheet for a rebuilt one, keeping its id, name and every Bot that chose it. */
  replaceSheet(id: string, file: File): Promise<ReplaceResult>;
  /**
   * Stores a sheet that came from one of the person's computers, as it was imported elsewhere. The
   * host validated it; only the local limit and storage can refuse it.
   */
  saveFetched(record: CustomPetRecord, blob: Blob): Promise<void>;
  /** Every stored sheet with its image, for copying to the person's computers. */
  blobs(): Promise<Array<{ record: CustomPetRecord; blob: Blob }>>;
}

export type ImportResult =
  | { ok: true; id: string; choice: string }
  | { ok: false; problem: SheetProblem };

export type ReplaceResult =
  | { ok: true; record: CustomPetRecord }
  | { ok: false; problem: SheetProblem };

export interface CustomPetsDependencies {
  storage: CustomPetStorage;
  readSize(blob: Blob): Promise<{ width: number; height: number } | null>;
  createUrl(blob: Blob): string;
  revokeUrl(url: string): void;
  newId(): string;
  now(): number;
}

async function readImageSize(blob: Blob): Promise<{ width: number; height: number } | null> {
  try {
    const bitmap = await createImageBitmap(blob);
    const size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
    return size;
  } catch {
    return null;
  }
}

export function browserDependencies(): CustomPetsDependencies {
  return {
    storage: createIndexedDbStorage(),
    readSize: readImageSize,
    createUrl: createPetSheetUrl,
    revokeUrl: revokePetSheetUrl,
    newId: () => newCustomId(),
    now: () => Date.now(),
  };
}

/** A store of the pets this device's person imported. Dependencies are injected so it can be tested. */
export function createCustomPetsStore(
  deps: CustomPetsDependencies,
): UseBoundStore<StoreApi<CustomPetsState>> {
  let loading: Promise<void> | null = null;
  return create<CustomPetsState>()((set, get) => ({
    pets: [],
    urls: {},
    loaded: false,
    load() {
      loading ??= deps.storage
        .list()
        .then((stored) => {
          const sorted = [...stored].sort((a, b) => a.record.createdAt - b.record.createdAt);
          const urls: Record<string, string> = {};
          for (const entry of sorted) urls[entry.record.id] = deps.createUrl(entry.blob);
          set({ pets: sorted.map((entry) => entry.record), urls, loaded: true });
          return undefined;
        })
        .catch(() => {
          // Storage unavailable: imported pets simply are not offered on this device.
          set({ loaded: true });
        });
      return loading;
    },
    async importSheet({ file, name }) {
      const fileProblem = checkSheetFile(file);
      if (fileProblem) return { ok: false, problem: fileProblem };
      const cleaned = cleanName(name);
      if (!cleaned) return { ok: false, problem: "name" };
      if (get().pets.length >= MAX_CUSTOM_PETS) return { ok: false, problem: "limit" };
      const size = await deps.readSize(file);
      if (!size) return { ok: false, problem: "unreadable" };
      const gridProblem = checkSheetDimensions(size.width, size.height);
      if (gridProblem) return { ok: false, problem: gridProblem };
      const record: CustomPetRecord = {
        id: deps.newId(),
        name: cleaned,
        createdAt: deps.now(),
        width: size.width,
        height: size.height,
        bytes: file.size,
      };
      try {
        await deps.storage.put({ record, blob: file });
      } catch {
        return { ok: false, problem: "storage" };
      }
      const url = deps.createUrl(file);
      set((state) => ({
        pets: [...state.pets, record],
        urls: { ...state.urls, [record.id]: url },
      }));
      return { ok: true, id: record.id, choice: customChoiceId(record.id) };
    },
    async replaceSheet(id, file) {
      const current = get().pets.find((pet) => pet.id === id);
      if (!current) return { ok: false, problem: "unreadable" };
      const fileProblem = checkSheetFile(file);
      if (fileProblem) return { ok: false, problem: fileProblem };
      const size = await deps.readSize(file);
      if (!size) return { ok: false, problem: "unreadable" };
      const gridProblem = checkSheetDimensions(size.width, size.height);
      if (gridProblem) return { ok: false, problem: gridProblem };
      const record: CustomPetRecord = {
        ...current,
        width: size.width,
        height: size.height,
        bytes: file.size,
      };
      try {
        await deps.storage.put({ record, blob: file });
      } catch {
        return { ok: false, problem: "storage" };
      }
      const previous = get().urls[id];
      const url = deps.createUrl(file);
      set((state) => ({
        pets: state.pets.map((pet) => (pet.id === id ? record : pet)),
        urls: { ...state.urls, [id]: url },
      }));
      if (previous) deps.revokeUrl(previous);
      return { ok: true, record };
    },
    async saveFetched(record, blob) {
      if (get().pets.some((pet) => pet.id === record.id)) return;
      if (get().pets.length >= MAX_CUSTOM_PETS) throw new Error("limit");
      await deps.storage.put({ record, blob });
      const url = deps.createUrl(blob);
      set((state) => ({
        pets: [...state.pets, record].sort((a, b) => a.createdAt - b.createdAt),
        urls: { ...state.urls, [record.id]: url },
      }));
    },
    async blobs() {
      try {
        return await deps.storage.list();
      } catch {
        return [];
      }
    },
    async remove(id) {
      try {
        await deps.storage.remove(id);
      } catch {
        return;
      }
      const url = get().urls[id];
      if (url) deps.revokeUrl(url);
      set((state) => {
        const urls = { ...state.urls };
        delete urls[id];
        return { pets: state.pets.filter((pet) => pet.id !== id), urls };
      });
    },
  }));
}

/** The store the app uses; it reads nothing until `load` runs, and only where IndexedDB exists. */
export const useCustomPetsStore = createCustomPetsStore(
  indexedDbAvailable()
    ? browserDependencies()
    : {
        storage: {
          list: async () => [],
          put: async () => undefined,
          remove: async () => undefined,
        },
        readSize: async () => null,
        createUrl: () => "",
        revokeUrl: () => undefined,
        newId: () => newCustomId(),
        now: () => Date.now(),
      },
);
