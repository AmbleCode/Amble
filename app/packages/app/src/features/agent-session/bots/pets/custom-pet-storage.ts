import type { CustomPetRecord } from "./custom-pets";

export interface StoredCustomPet {
  record: CustomPetRecord;
  blob: Blob;
}

/**
 * Where this device keeps imported sheets: this browser profile. Copies also go to the person's own
 * computers (see host-pets-store); nothing is sent to any other service.
 */
export interface CustomPetStorage {
  list(): Promise<StoredCustomPet[]>;
  put(entry: StoredCustomPet): Promise<void>;
  remove(id: string): Promise<void>;
}

const DATABASE = "amble-bot-pets";
const STORE = "sheets";

function request<T>(source: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    source.addEventListener("success", () => resolve(source.result));
    source.addEventListener("error", () =>
      reject(source.error ?? new Error("IndexedDB request failed")),
    );
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.addEventListener("complete", () => resolve());
    transaction.addEventListener("error", () =>
      reject(transaction.error ?? new Error("IndexedDB failed")),
    );
    transaction.addEventListener("abort", () =>
      reject(transaction.error ?? new Error("IndexedDB aborted")),
    );
  });
}

export function indexedDbAvailable(): boolean {
  return typeof indexedDB !== "undefined";
}

export function createIndexedDbStorage(databaseName: string = DATABASE): CustomPetStorage {
  let opened: Promise<IDBDatabase> | null = null;
  const open = () => {
    opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const opening = indexedDB.open(databaseName, 1);
      opening.addEventListener("upgradeneeded", () => {
        opening.result.createObjectStore(STORE, { keyPath: "record.id" });
      });
      opening.addEventListener("success", () => resolve(opening.result));
      opening.addEventListener("error", () =>
        reject(opening.error ?? new Error("Could not open IndexedDB")),
      );
    });
    return opened;
  };
  return {
    async list() {
      const db = await open();
      const all = await request<StoredCustomPet[]>(
        db.transaction(STORE, "readonly").objectStore(STORE).getAll(),
      );
      return all.filter((entry) => entry?.record?.id && entry.blob instanceof Blob);
    },
    async put(entry) {
      const db = await open();
      const transaction = db.transaction(STORE, "readwrite");
      transaction.objectStore(STORE).put(entry);
      await transactionDone(transaction);
    },
    async remove(id) {
      const db = await open();
      const transaction = db.transaction(STORE, "readwrite");
      transaction.objectStore(STORE).delete(id);
      await transactionDone(transaction);
    },
  };
}
