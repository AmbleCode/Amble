import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, lstat, open, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { FileTransferCommitCode } from "@getpaseo/protocol/file-transfer";

export { resolveSendableSourceFile, transferFileName } from "./sendable.js";

export const UPLOAD_ID_PATTERN = /^upload_[a-f0-9-]{36}$/;

export interface CommitReceivedFileInput {
  uploadsRoot: string;
  downloadsDirectory?: string;
  uploadId: string;
  fileName: string;
  size: number;
  sha256: string;
}

export type CommitReceivedFileResult =
  | { status: "saved"; path: string; fileName: string; size: number; sha256: string }
  | { status: "denied" | "failed"; code: FileTransferCommitCode };

interface Failure {
  status: "denied" | "failed";
  code: FileTransferCommitCode;
}
interface VerifiedUpload {
  path: string;
  digest: string;
}

export function defaultDownloadsDirectory(): string {
  return path.join(os.homedir(), "Downloads");
}

function safeFileName(value: string): string {
  return (
    value
      .split(/[\\/]/)
      .pop()
      ?.replace(/[\p{Cc}<>:"|?*]/gu, "_")
      .trim()
      .slice(0, 255) || "file"
  );
}

function uniqueCandidate(directory: string, fileName: string, attempt: number): string {
  if (attempt === 0) return path.join(directory, fileName);
  const extension = path.extname(fileName);
  const stem = extension ? fileName.slice(0, -extension.length) : fileName;
  return path.join(directory, `${stem} (${attempt})${extension}`);
}

async function hashFile(filePath: string): Promise<string> {
  const hash = createHash("sha256");
  const handle = await open(filePath, "r");
  try {
    const buffer = Buffer.alloc(1024 * 1024);
    for (;;) {
      const { bytesRead } = await handle.read(buffer, 0, buffer.length, null);
      if (bytesRead === 0) break;
      hash.update(buffer.subarray(0, bytesRead));
    }
  } finally {
    await handle.close();
  }
  return hash.digest("hex");
}

function validCommitInput(input: CommitReceivedFileInput): boolean {
  return (
    UPLOAD_ID_PATTERN.test(input.uploadId) &&
    input.fileName === path.basename(input.fileName) &&
    input.fileName !== "." &&
    input.fileName !== ".." &&
    !Array.from(input.fileName).some((char) => char.charCodeAt(0) < 32) &&
    Number.isSafeInteger(input.size) &&
    input.size >= 0 &&
    /^[a-f0-9]{64}$/.test(input.sha256)
  );
}

async function verifyUpload(input: CommitReceivedFileInput): Promise<VerifiedUpload | Failure> {
  const sourcePath = path.join(input.uploadsRoot, input.uploadId, input.fileName);
  let details;
  try {
    details = await lstat(sourcePath);
  } catch {
    return { status: "denied", code: "FILE_TRANSFER_NOT_FOUND" };
  }
  if (!details.isFile() || details.isSymbolicLink())
    return { status: "denied", code: "FILE_TRANSFER_NOT_FOUND" };
  if (details.size !== input.size)
    return { status: "denied", code: "FILE_TRANSFER_INTEGRITY_FAILED" };
  let digest: string;
  try {
    digest = await hashFile(sourcePath);
  } catch {
    return { status: "failed", code: "FILE_TRANSFER_FAILED" };
  }
  if (digest !== input.sha256) return { status: "denied", code: "FILE_TRANSFER_INTEGRITY_FAILED" };
  return { path: sourcePath, digest };
}

async function resolveDownloadsDirectory(explicit?: string): Promise<string | null> {
  const directory = explicit ?? defaultDownloadsDirectory();
  try {
    return (await stat(directory)).isDirectory() ? directory : null;
  } catch {
    return null;
  }
}

async function moveWithoutOverwrite(source: string, destination: string): Promise<void> {
  // Creation must be exclusive on every filesystem. A preflight existence check
  // followed by POSIX rename can overwrite a destination created in between.
  await copyFile(source, destination, constants.COPYFILE_EXCL);
  await rm(source, { force: true });
}

async function placeInDownloads(
  sourcePath: string,
  downloadsDirectory: string,
  fileName: string,
  size: number,
  digest: string,
): Promise<CommitReceivedFileResult> {
  for (let attempt = 0; attempt < 1000; attempt += 1) {
    const destination = uniqueCandidate(downloadsDirectory, fileName, attempt);
    try {
      await moveWithoutOverwrite(sourcePath, destination);
      await rm(path.dirname(sourcePath), { recursive: true, force: true }).catch(() => {});
      return {
        status: "saved",
        path: destination,
        fileName: path.basename(destination),
        size,
        sha256: digest,
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") continue;
      // A failed copy must not leave a partial file under the final name.
      await rm(destination, { force: true }).catch(() => undefined);
      return { status: "failed", code: "FILE_TRANSFER_FAILED" };
    }
  }
  return { status: "failed", code: "FILE_TRANSFER_FAILED" };
}

/**
 * Move one completed upload into the receiving computer's Downloads folder.
 * The upload path is reconstructed from the opaque upload ID and sanitized
 * name, never from a caller-supplied path.
 */
export async function commitReceivedFile(
  input: CommitReceivedFileInput,
): Promise<CommitReceivedFileResult> {
  if (!validCommitInput(input)) return { status: "denied", code: "FILE_TRANSFER_NOT_FOUND" };
  const verified = await verifyUpload(input);
  if ("status" in verified) return verified;
  const downloadsDirectory = await resolveDownloadsDirectory(input.downloadsDirectory);
  if (!downloadsDirectory) return { status: "failed", code: "FILE_TRANSFER_DOWNLOADS_UNAVAILABLE" };
  return placeInDownloads(
    verified.path,
    downloadsDirectory,
    safeFileName(input.fileName),
    input.size,
    verified.digest,
  );
}

export async function discardReceivedFile(input: {
  uploadsRoot: string;
  uploadId: string;
}): Promise<void> {
  if (!UPLOAD_ID_PATTERN.test(input.uploadId)) return;
  await rm(path.join(input.uploadsRoot, input.uploadId), { recursive: true, force: true }).catch(
    () => undefined,
  );
}

export {
  allowsFileTransfer,
  resolveFileTransferDenial,
  uploadTransferPolicy,
  type FileTransferDenial,
} from "./policy.js";
