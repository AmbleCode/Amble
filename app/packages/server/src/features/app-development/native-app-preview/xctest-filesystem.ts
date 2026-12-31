import { randomBytes } from "node:crypto";
import { constants } from "node:fs";
import { open, rename, lstat, realpath, rm, unlink } from "node:fs/promises";
import path from "node:path";
import { readBoundedExplorerFile } from "../../../server/file-explorer/service.js";
import type { XCTestCaptureFilesystem } from "./xctest-capture.js";
import type { XCTestIpcFilesystem } from "./xctest-input.js";
import { NATIVE_PREVIEW_MAX_FRAME_BYTES } from "@getpaseo/protocol/native-preview";

const MAX_BYTES = 16 * 1024;
const MAX_FRAME_BYTES = NATIVE_PREVIEW_MAX_FRAME_BYTES;
const MAX_ELEMENTS_BYTES = 512 * 1024;
const NAME =
  /^(?:request|response|ready|capture-request|capture-response|elements-request|elements-response)\.json$/u;
const WRITABLE = new Set(["request.json", "capture-request.json", "elements-request.json"]);
const FRAME = "frame.png";

export interface XCTestIpcFilesystemOptions {
  root: string;
  directory: string;
  authorize?: () => boolean;
}
function denied(): Error {
  return new Error("IOS_XCTEST_IPC_PATH_DENIED");
}
function checkName(name: string): void {
  if (!NAME.test(name)) throw denied();
}
function inside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return (
    Boolean(relative) &&
    !path.isAbsolute(relative) &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`)
  );
}

/** Host-owned, fixed-name XCTest IPC files. No arbitrary path or remote URL is accepted. */
export async function createXCTestIpcFilesystem(
  options: XCTestIpcFilesystemOptions,
): Promise<XCTestIpcFilesystem & XCTestCaptureFilesystem> {
  options = { ...options };
  const authorize = options.authorize ?? (() => true);
  if (!path.isAbsolute(options.root) || !path.isAbsolute(options.directory) || !authorize())
    throw denied();
  const root = await realpath(options.root).catch(() => {
    throw denied();
  });
  const directory = await realpath(options.directory).catch(() => {
    throw denied();
  });
  if (!inside(root, directory)) throw denied();
  const revalidate = async (): Promise<void> => {
    if (!authorize() || (await realpath(options.directory).catch(() => "")) !== directory)
      throw denied();
  };
  const fixedPath = (value: string): { name: string; file: string } => {
    const name = path.isAbsolute(value) ? path.basename(value) : value;
    if (
      path.isAbsolute(value) &&
      path.dirname(value) !== directory &&
      path.dirname(value) !== path.resolve(options.directory)
    )
      throw denied();
    checkName(name);
    return { name, file: path.join(directory, name) };
  };
  const read = async (name: string, maxBytes: number): Promise<string> => {
    await revalidate();
    const file = fixedPath(name).file;
    const bytes = await readBoundedExplorerFile(
      { root: directory, relativePath: path.basename(file) },
      // Only the element list may be larger than a request.
      Math.min(
        maxBytes,
        path.basename(file) === "elements-response.json" ? MAX_ELEMENTS_BYTES : MAX_BYTES,
      ),
    );
    await revalidate();
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  };
  const writeAtomic = async (name: string, contents: string): Promise<void> => {
    const targetPath = fixedPath(name);
    if (!WRITABLE.has(targetPath.name) || Buffer.byteLength(contents, "utf8") > MAX_BYTES)
      throw denied();
    await revalidate();
    const target = targetPath.file;
    const temporary = path.join(directory, `.request-${randomBytes(16).toString("hex")}.tmp`);
    let committed = false;
    const handle = await open(temporary, "wx", 0o600);
    try {
      await handle.writeFile(contents, "utf8");
      await handle.sync();
      await revalidate();
      try {
        if ((await lstat(target)).isSymbolicLink()) throw denied();
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
      }
      await rename(temporary, target);
      committed = true;
    } finally {
      await handle.close();
      if (!committed)
        await unlink(temporary).catch((error: NodeJS.ErrnoException) => {
          if (error.code !== "ENOENT") throw error;
        });
    }
  };
  const remove = async (name: string): Promise<void> => {
    const file = fixedPath(name).file;
    // A folder already cleared away leaves nothing to remove, and must not fail a Stop.
    const gone = await lstat(directory).then(
      () => false,
      (error: NodeJS.ErrnoException) => error.code === "ENOENT",
    );
    if (gone) return;
    await revalidate();
    await rm(file, { force: true });
  };
  /** The one binary file: the helper's latest screen, bounded and never followed through a link. */
  const readFrame = async (): Promise<Uint8Array> => {
    await revalidate();
    const file = path.join(directory, FRAME);
    if ((await lstat(file)).isSymbolicLink()) throw denied();
    const handle = await open(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      const metadata = await handle.stat();
      if (!metadata.isFile() || metadata.size < 1 || metadata.size > MAX_FRAME_BYTES)
        throw denied();
      const bytes = new Uint8Array(metadata.size);
      let offset = 0;
      while (offset < bytes.byteLength) {
        const { bytesRead } = await handle.read(bytes, offset, bytes.byteLength - offset, offset);
        if (!bytesRead) throw denied();
        offset += bytesRead;
      }
      await revalidate();
      return bytes;
    } finally {
      await handle.close();
    }
  };
  return { read, writeAtomic, remove, readFrame };
}
