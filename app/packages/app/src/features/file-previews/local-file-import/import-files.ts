import { Buffer } from "buffer";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
export const MAX_IMPORT_BYTES = 8 * 1024 * 1024;
interface ImportCallbacks {
  isActive(): boolean;
  confirmReplacement(path: string): Promise<boolean>;
  progress(name: string): void;
  failure(name: string, code: string): void;
}
interface ImportDestination {
  client: Pick<DaemonClient, "importFile">;
  workspaceRoot: string;
  directory: string;
}
async function importOne(
  file: File,
  destination: ImportDestination,
  callbacks: ImportCallbacks,
): Promise<boolean> {
  if (file.size > MAX_IMPORT_BYTES) throw new Error("FILE_IMPORT_TOO_LARGE");
  const contentBase64 = Buffer.from(await file.arrayBuffer()).toString("base64");
  if (!callbacks.isActive()) return false;
  const path = destination.directory === "." ? file.name : `${destination.directory}/${file.name}`;
  const input = {
    cwd: destination.workspaceRoot,
    path,
    contentBase64,
    expectedRevision: null as string | null,
  };
  let result = await destination.client.importFile(input);
  if (!callbacks.isActive()) return false;
  if (result.status === "exists" && result.revision) {
    const replace = await callbacks.confirmReplacement(path);
    if (!callbacks.isActive() || !replace) return false;
    result = await destination.client.importFile({ ...input, expectedRevision: result.revision });
  }
  if (result.status === "imported") return true;
  throw new Error(
    result.status === "conflict" ? "FILE_IMPORT_CONFLICT" : (result.error ?? "FILE_IMPORT_FAILED"),
  );
}
export async function importDroppedFiles(
  files: File[],
  destination: ImportDestination,
  callbacks: ImportCallbacks,
) {
  let imported = 0;
  let failed = 0;
  for (const file of files) {
    if (!callbacks.isActive()) break;
    callbacks.progress(file.name);
    try {
      if (await importOne(file, destination, callbacks)) imported++;
    } catch (error) {
      failed++;
      const code =
        error instanceof Error && /^FILE_IMPORT_[A-Z_]+$/.test(error.message)
          ? error.message
          : "FILE_IMPORT_FAILED";
      if (callbacks.isActive()) callbacks.failure(file.name, code);
    }
  }
  return { imported, failed };
}
