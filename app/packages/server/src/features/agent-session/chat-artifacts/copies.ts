import { createHash, randomUUID } from "node:crypto";
import {
  copyFile,
  mkdir,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PRIVATE_DIRECTORY_MODE, PRIVATE_FILE_MODE } from "../../../server/private-files.js";

export const MAX_COPY_BYTES = 20 * 1024 * 1024;

const WORKSPACE_FOLDERS = ["chat-workspaces", "worktrees"];

// Credentials stay with their owner: such files are listed but never copied.
const SECRET_NAME =
  /^(?:\.env(?:\..+)?|\.npmrc|\.netrc|\.pgpass|id_(?:rsa|dsa|ecdsa|ed25519)|credentials(?:\.json)?|.+\.(?:pem|p12|pfx|jks|keystore))$/i;

export const sha256 = (value: string | Buffer): string =>
  createHash("sha256").update(value).digest("hex");

/** The readable per-chat directory name under `uploads/chat-artifacts`. */
export const agentDirectoryKey = (agentId: string): string => sha256(agentId).slice(0, 32);

export async function fileSize(filePath: string): Promise<number | null> {
  try {
    const stats = await stat(filePath);
    return stats.isFile() ? stats.size : null;
  } catch {
    return null;
  }
}

function isInside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return (
    relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
}

async function canonical(target: string): Promise<string | null> {
  try {
    return await realpath(target);
  } catch {
    return null;
  }
}

/**
 * The host's own copies of artifact bytes, addressed by content, plus the readable
 * per-chat names the existing upload download route can open once an original is gone.
 * Nothing here ever writes to or removes a file outside these two directories.
 */
export class ArtifactCopies {
  private readonly blobs: string;
  private readonly readable: string;
  private readonly hostHome: string;
  private readonly uploads: string;

  private readonly temporary: string;

  constructor(hostHome: string, temporaryDirectory: string = os.tmpdir()) {
    this.temporary = temporaryDirectory;
    this.hostHome = path.resolve(hostHome);
    this.uploads = path.join(this.hostHome, "uploads");
    this.blobs = path.join(this.hostHome, "chat-artifacts");
    this.readable = path.join(this.uploads, "chat-artifacts");
  }

  /**
   * Copies a file the chat made or was given. Only files inside the chat's workspace, the
   * temporary directory (where providers leave generated images) or the upload store are
   * copied; a link to anything else is listed without a copy.
   */
  async copy(source: string, cwd: string, size: number): Promise<string | null> {
    if (size > MAX_COPY_BYTES || SECRET_NAME.test(path.basename(source))) return null;
    const real = await canonical(source);
    if (!real || SECRET_NAME.test(path.basename(real))) return null;
    const uploads = await canonical(this.uploads);
    const home = await canonical(this.hostHome);
    const roots = await Promise.all([canonical(cwd), canonical(this.temporary)]);
    const inUploads = uploads !== null && isInside(uploads, real);
    // The host's own state is never an artifact, even when a workspace or temp folder holds it.
    // Chats without a project and worktrees are workspaces that happen to live in that folder.
    if (!inUploads) {
      const hostState =
        home !== null &&
        isInside(home, real) &&
        !WORKSPACE_FOLDERS.some((folder) => isInside(path.join(home, folder), real));
      if (hostState) return null;
      if (!roots.some((root) => root !== null && isInside(root, real))) return null;
    }
    let bytes: Buffer;
    try {
      bytes = await readFile(real);
    } catch {
      return null;
    }
    if (bytes.byteLength > MAX_COPY_BYTES) return null;
    if (bytes.subarray(0, 64).toString("latin1").includes("PRIVATE KEY-----")) return null;
    return this.store(bytes);
  }

  async store(bytes: Buffer): Promise<string> {
    const hash = sha256(bytes);
    const target = path.join(this.blobs, hash);
    if ((await fileSize(target)) === bytes.byteLength) return hash;
    await mkdir(this.blobs, { recursive: true, mode: PRIVATE_DIRECTORY_MODE });
    const temporary = `${target}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, bytes, { mode: PRIVATE_FILE_MODE, flag: "wx" });
      await rename(temporary, target);
    } finally {
      await rm(temporary, { force: true });
    }
    return hash;
  }

  /** A path under the upload store holding the copy, or null when the copy is gone. */
  async publish(input: {
    agentId: string;
    artifactId: string;
    label: string;
    hash: string;
  }): Promise<string | null> {
    const blob = path.join(this.blobs, input.hash);
    const name = input.label.replace(/[<>:"/\\|?*\p{Cc}]/gu, "_").slice(-120) || "artifact";
    const directory = path.join(
      this.agentDirectory(input.agentId),
      sha256(`${input.artifactId}\n${input.hash}`).slice(0, 32),
    );
    const target = path.join(directory, name.startsWith(".") ? `_${name}` : name);
    if ((await fileSize(target)) !== null) return target;
    if ((await fileSize(blob)) === null) return null;
    try {
      await mkdir(directory, { recursive: true, mode: PRIVATE_DIRECTORY_MODE });
      // A separate file: a hard link would let a write to this name change the stored content.
      await copyFile(blob, target);
      return target;
    } catch {
      // The blob or directory disappeared while publishing: the caller shows it as unavailable.
      return null;
    }
  }

  /** Removes a chat's readable names; the content goes through `release`. */
  async withdraw(agentId: string): Promise<void> {
    await rm(this.agentDirectory(agentId), { recursive: true, force: true }).catch(() => undefined);
  }

  async release(hash: string): Promise<void> {
    await rm(path.join(this.blobs, hash), { force: true }).catch(() => undefined);
  }

  /** Readable directory keys left from earlier runs. */
  async readableKeys(): Promise<string[]> {
    try {
      return (await readdir(this.readable, { withFileTypes: true }))
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name);
    } catch {
      return [];
    }
  }

  /** Removes readable chat copies that no live chat owns. */
  async pruneReadable(keep: ReadonlySet<string>): Promise<void> {
    for (const key of await this.readableKeys()) {
      if (!keep.has(key)) {
        await rm(path.join(this.readable, key), { recursive: true, force: true }).catch(
          () => undefined,
        );
      }
    }
  }

  /** Stored content blobs left from earlier runs. */
  async blobNames(): Promise<string[]> {
    try {
      return (await readdir(this.blobs, { withFileTypes: true }))
        .filter((entry) => entry.isFile())
        .map((entry) => entry.name);
    } catch {
      return [];
    }
  }

  /** Releases content blobs no chat record refers to any more. */
  async pruneBlobs(used: ReadonlySet<string>): Promise<void> {
    for (const hash of await this.blobNames()) {
      if (!used.has(hash)) await this.release(hash);
    }
  }

  private agentDirectory(agentId: string): string {
    return path.join(this.readable, agentDirectoryKey(agentId));
  }
}
