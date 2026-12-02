// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { Directory, File } from "expo-file-system";
import * as FileSystem from "expo-file-system/legacy";

export type AttachmentFileInfo =
  | { exists: true; isDirectory: boolean; size: number | null }
  | { exists: false };

export interface AttachmentFileSystem {
  readonly cacheDirectory: string | null;
  getInfo(uri: string): Promise<AttachmentFileInfo>;
  makeDirectory(uri: string, options: { intermediates: boolean }): Promise<void>;
  writeBytes(uri: string, bytes: Uint8Array): Promise<void>;
  copy(input: { from: string; to: string }): Promise<void>;
  readAsBase64(uri: string): Promise<string>;
  readBytes(uri: string): Promise<Uint8Array>;
  delete(uri: string, options: { idempotent: boolean }): Promise<void>;
  listDirectory(uri: string): Promise<string[]>;
}

export function createExpoAttachmentFileSystem(): AttachmentFileSystem {
  return {
    cacheDirectory: FileSystem.cacheDirectory,
    async getInfo(uri) {
      // The legacy getInfoAsync cannot be called on Android: its native options record has no
      // default constructor. File and Directory throw when the path is the other kind.
      try {
        const file = new File(uri);
        if (file.exists) {
          return {
            exists: true,
            isDirectory: false,
            size: typeof file.size === "number" ? file.size : null,
          };
        }
      } catch {
        // The path is a directory (or is not a file URI); fall through to the directory probe.
      }
      try {
        if (new Directory(uri).exists) {
          return { exists: true, isDirectory: true, size: null };
        }
      } catch {
        // Not a directory either.
      }
      return { exists: false };
    },
    async makeDirectory(uri, options) {
      await FileSystem.makeDirectoryAsync(uri, options);
    },
    async writeBytes(uri, bytes) {
      new File(uri).write(bytes);
    },
    async copy(input) {
      await FileSystem.copyAsync(input);
    },
    async readAsBase64(uri) {
      return await new File(uri).base64();
    },
    async readBytes(uri) {
      return await new File(uri).bytes();
    },
    async delete(uri, options) {
      await FileSystem.deleteAsync(uri, options);
    },
    async listDirectory(uri) {
      return await FileSystem.readDirectoryAsync(uri);
    },
  };
}
