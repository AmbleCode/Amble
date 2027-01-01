/** Web and desktop: IndexedDB, which stays on this device. Phones use `.native.ts`. */
import type { RecordingBackend, StoredRecording } from "./recording-store.types";

const DATABASE = "amble-dictation";
const RECORDINGS = "recordings";
const CHUNKS = "chunks";

function settle<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.addEventListener("success", () => resolve(request.result));
    request.addEventListener("error", () => reject(request.error));
  });
}

function committed(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.addEventListener("complete", () => resolve());
    transaction.addEventListener("error", () => reject(transaction.error));
    transaction.addEventListener("abort", () => reject(transaction.error));
  });
}

const chunksOf = (id: string) => IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]);

export function createRecordingBackend(): RecordingBackend {
  let database: Promise<IDBDatabase> | null = null;

  function open(): Promise<IDBDatabase> {
    database ??= new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DATABASE, 1);
      request.addEventListener("upgradeneeded", () => {
        request.result.createObjectStore(RECORDINGS, { keyPath: "id" });
        request.result.createObjectStore(CHUNKS);
      });
      request.addEventListener("success", () => resolve(request.result));
      request.addEventListener("error", () => reject(request.error));
      // Asks the browser not to evict the recordings when the disk runs low.
      void globalThis.navigator?.storage?.persist?.().catch(() => false);
    }).catch((error: unknown) => {
      database = null;
      throw error;
    });
    return database;
  }

  return {
    async list() {
      if (typeof indexedDB === "undefined") return [];
      const transaction = (await open()).transaction(RECORDINGS, "readonly");
      return settle<StoredRecording[]>(transaction.objectStore(RECORDINGS).getAll());
    },
    async read(id) {
      const transaction = (await open()).transaction(CHUNKS, "readonly");
      return settle<string[]>(transaction.objectStore(CHUNKS).getAll(chunksOf(id)));
    },
    async append(recording, seq, segment) {
      const transaction = (await open()).transaction([RECORDINGS, CHUNKS], "readwrite");
      const done = committed(transaction);
      transaction.objectStore(RECORDINGS).put(recording);
      transaction.objectStore(CHUNKS).put(segment, [recording.id, seq]);
      await done;
    },
    async remove(id) {
      const transaction = (await open()).transaction([RECORDINGS, CHUNKS], "readwrite");
      const done = committed(transaction);
      transaction.objectStore(RECORDINGS).delete(id);
      transaction.objectStore(CHUNKS).delete(chunksOf(id));
      await done;
    },
  };
}
