import { constants } from "node:fs";
import { lstat, mkdir, open, realpath } from "node:fs/promises";
import path from "node:path";

export const XCTEST_SOURCE_FILES = [
  "AmblePreview.xcodeproj/project.pbxproj",
  "AmblePreview.xcodeproj/xcshareddata/xcschemes/AmblePreview.xcscheme",
  "AmblePreviewTests.swift",
] as const;

async function verifyCachedSource(file: string, bytes: Buffer): Promise<void> {
  const existing = await lstat(file);
  if (existing.isSymbolicLink()) throw new Error("IOS_XCTEST_BUILD_ESCAPE");
  const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    const metadata = await handle.stat();
    if (!metadata.isFile() || metadata.size !== bytes.byteLength)
      throw new Error("IOS_XCTEST_BUILD_INVALID");
    const actual = Buffer.alloc(bytes.byteLength);
    let offset = 0;
    while (offset < actual.byteLength) {
      const result = await handle.read(actual, offset, actual.byteLength - offset, offset);
      if (!result.bytesRead) throw new Error("IOS_XCTEST_BUILD_INVALID");
      offset += result.bytesRead;
    }
    if (!actual.equals(bytes)) throw new Error("IOS_XCTEST_BUILD_INVALID");
  } finally {
    await handle.close();
  }
}

/** Xcode cannot read ASAR paths. Materialize only the bounded, digest-pinned helper. */
export async function stageXCTestSource(
  buildRoot: string,
  sourceBytes: readonly Buffer[],
  signal: AbortSignal,
): Promise<string> {
  if (sourceBytes.length !== XCTEST_SOURCE_FILES.length)
    throw new Error("IOS_XCTEST_SOURCE_READ_FAILED");
  const root = path.join(buildRoot, "source");
  const directories = [
    root,
    path.join(root, "AmblePreview.xcodeproj"),
    path.join(root, "AmblePreview.xcodeproj", "xcshareddata"),
    path.join(root, "AmblePreview.xcodeproj", "xcshareddata", "xcschemes"),
  ];
  for (const directory of directories) {
    if (signal.aborted) throw new Error("IOS_XCTEST_CANCELLED");
    await mkdir(directory, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "EEXIST") throw error;
    });
    const metadata = await lstat(directory);
    if (
      !metadata.isDirectory() ||
      metadata.isSymbolicLink() ||
      (await realpath(directory)) !== directory
    )
      throw new Error("IOS_XCTEST_BUILD_ESCAPE");
  }
  for (const [index, relative] of XCTEST_SOURCE_FILES.entries()) {
    if (signal.aborted) throw new Error("IOS_XCTEST_CANCELLED");
    const file = path.join(root, relative);
    const bytes = sourceBytes[index]!;
    if (bytes.byteLength > 512 * 1024) throw new Error("IOS_XCTEST_SOURCE_TOO_LARGE");
    let handle;
    try {
      handle = await open(file, "wx", 0o600);
      await handle.writeFile(bytes);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
      // Never overwrite an existing cache entry or follow a link out of the cache.
      await verifyCachedSource(file, bytes);
    } finally {
      await handle?.close();
    }
  }
  return root;
}
