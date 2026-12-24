import { open, rename, rm, type FileHandle } from "node:fs/promises";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import {
  validDescriptor,
  DOWNLOAD_CHUNK_LIMIT,
  type SaveDescriptor,
} from "../../../app/src/features/app-development/vscode-studio/downloads/contracts/index";
import type { StudioNativeSave } from "./bridge";
/** Only the native user chooser supplies the destination. No path/URL arrives from the app. */
export function createNativeStudioSaveProducer(input: {
  chooseDestination(suggestedName: string): Promise<string | undefined>;
}) {
  return async (file: SaveDescriptor, signal: AbortSignal): Promise<StudioNativeSave | null> => {
    if (!validDescriptor(file)) throw new Error("DOWNLOAD_LIMIT");
    signal.throwIfAborted();
    const destination = await input.chooseDestination(file.name);
    signal.throwIfAborted();
    if (!destination) return null;
    const temporary = join(dirname(destination), `.amble-studio-save-${randomUUID()}.tmp`);
    let handle: FileHandle | undefined;
    try {
      handle = await open(temporary, "wx", 0o600);
      signal.throwIfAborted();
    } catch (error) {
      if (handle) {
        await handle.close().catch(() => {});
        await rm(temporary, { force: true }).catch(() => {});
      }
      throw error;
    }
    let aborted = false;
    let committed = false;
    let cleaned = false;
    let received = 0;
    let tail: Promise<void> = Promise.resolve();
    const queue = (operation: () => Promise<void>) => {
      const next = tail.then(operation);
      tail = next.catch(() => {});
      return next;
    };
    const abort = () => {
      aborted = true;
      return queue(async () => {
        if (cleaned) return;
        await handle?.close().catch(() => {});
        handle = undefined;
        if (!committed) await rm(temporary, { force: true });
        cleaned = true;
      });
    };
    const cancel = () => {
      void abort().catch(() => {});
    };
    signal.addEventListener("abort", cancel, { once: true });
    return {
      write: (bytes) =>
        queue(async () => {
          if (aborted || committed || !handle) throw new Error("DOWNLOAD_CANCELLED");
          signal.throwIfAborted();
          if (bytes.length > DOWNLOAD_CHUNK_LIMIT || received + bytes.length > file.size)
            throw new Error("DOWNLOAD_LIMIT");
          let offset = 0;
          while (offset < bytes.length) {
            const written = await handle.write(bytes, offset, bytes.length - offset);
            if (written.bytesWritten === 0) throw new Error("DOWNLOAD_SAVE_FAILED");
            offset += written.bytesWritten;
            if (aborted) throw new Error("DOWNLOAD_CANCELLED");
          }
          received += bytes.length;
        }),
      commit: () =>
        queue(async () => {
          if (aborted || committed || !handle) throw new Error("DOWNLOAD_CANCELLED");
          signal.throwIfAborted();
          if (received !== file.size) throw new Error("DOWNLOAD_INTEGRITY_FAILED");
          await handle.sync();
          await handle.close();
          handle = undefined;
          signal.throwIfAborted();
          if (aborted) throw new Error("DOWNLOAD_CANCELLED");
          await rename(temporary, destination);
          committed = true;
          signal.removeEventListener("abort", cancel);
        }),
      abort: async () => {
        signal.removeEventListener("abort", cancel);
        await abort();
      },
    };
  };
}
