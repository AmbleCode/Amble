// Kept files adapt Saved artifacts (a host copy with a note that outlives its chat) from
// Conduit/Services/ArtifactPins.swift (hermes-conduit, MIT). See legal/third-party-notices.txt.
import { randomUUID } from "node:crypto";
import { copyFile, lstat, mkdir, readFile, realpath, rm } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import { KeptFileSchema, type KeptFile } from "@getpaseo/protocol/artifacts";
import { MAX_FILE_UPLOAD_BYTES } from "@getpaseo/protocol/file-upload";
import { writePrivateFileAtomicSync } from "../../../server/private-files.js";
import { ArtifactsFailure, ArtifactsStorageError } from "./errors.js";

const IndexSchema = z.object({ version: z.literal(1), files: z.array(KeptFileSchema) });

export interface KeptFiles {
  list(): Promise<KeptFile[]>;
  add(input: {
    uploadPath: string;
    fileName: string;
    mimeType: string;
    note?: string;
  }): Promise<void>;
  setNote(fileId: string, note: string): Promise<void>;
  remove(fileId: string): Promise<void>;
}

function missing(): ArtifactsFailure {
  return new ArtifactsFailure("ARTIFACTS_NOT_FOUND", "This file is no longer available.");
}

function safeName(value: string): string {
  const name = path
    .basename(value)
    .replace(/[\p{Cc}\\/:*?"<>|]/gu, "_")
    .trim();
  return name && name !== "." && name !== ".." ? name : "file";
}

/**
 * Copies live under `uploads/kept/` so the existing upload download route serves them; the
 * index sits beside the artifact store. Callers serialize writes.
 */
export function createKeptFiles(hostHome: string, now: () => Date = () => new Date()): KeptFiles {
  const index = path.join(hostHome, "artifacts", "kept.json");
  const uploads = path.join(hostHome, "uploads");
  const root = path.join(uploads, "kept");

  async function read(): Promise<KeptFile[]> {
    try {
      return IndexSchema.parse(JSON.parse(await readFile(index, "utf8"))).files;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw new ArtifactsStorageError(
        "Kept files could not be read. Restore their backup before continuing.",
      );
    }
  }

  function write(files: KeptFile[]): void {
    writePrivateFileAtomicSync(index, JSON.stringify({ version: 1, files }));
  }

  /** The upload to copy: a regular file whose real path is inside the upload store. */
  async function source(uploadPath: string): Promise<{ file: string; size: number }> {
    try {
      const file = await realpath(uploadPath);
      const inside = path.relative(await realpath(uploads), file);
      if (inside && !inside.startsWith("..") && !path.isAbsolute(inside)) {
        const info = await lstat(file);
        if (info.isFile() && info.size <= MAX_FILE_UPLOAD_BYTES) return { file, size: info.size };
      }
    } catch {
      // Reported below; a host path in the reason would tell the caller nothing useful.
    }
    throw missing();
  }

  return {
    list: read,
    async add(input) {
      const files = await read();
      const original = await source(input.uploadPath);
      const id = `kept_${randomUUID()}`;
      const fileName = safeName(input.fileName);
      const target = path.join(root, id, fileName);
      const note = input.note?.trim();
      try {
        await mkdir(path.dirname(target), { recursive: true });
        await copyFile(original.file, target);
        const entry = KeptFileSchema.parse({
          id,
          fileName,
          mimeType: input.mimeType,
          size: original.size,
          ...(note ? { note } : {}),
          keptAt: now().toISOString(),
          path: target,
        });
        write([entry, ...files]);
      } catch (error) {
        await rm(path.join(root, id), { recursive: true, force: true });
        throw error;
      }
    },
    async setNote(fileId, note) {
      const files = await read();
      const found = files.find((file) => file.id === fileId);
      if (!found) throw missing();
      const next = note.trim();
      if (next) found.note = next;
      else delete found.note;
      write(files);
    },
    async remove(fileId) {
      const files = await read();
      const found = files.find((file) => file.id === fileId);
      if (!found) throw missing();
      write(files.filter((file) => file !== found));
      // Named from the listed id, never from a caller's path.
      await rm(path.join(root, found.id), { recursive: true, force: true });
    },
  };
}
