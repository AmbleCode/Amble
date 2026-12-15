import { randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, sep } from "node:path";
import { PublishSetupError } from "./contracts.js";

const MAX_BYTES = 256 * 1024;

const isMissing = (error: unknown): boolean => (error as NodeJS.ErrnoException)?.code === "ENOENT";

async function statOrNull(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if (isMissing(error)) return null;
    throw new PublishSetupError("PUBLISH_SETUP_PATH");
  }
}

/**
 * The absolute path of a project file, only when every existing part is a real folder inside the
 * project and the file itself is a plain single-link file. Symlinks and junctions are refused.
 */
export async function projectFile(root: string, relativePath: string): Promise<string> {
  const parts = relativePath.split("/");
  if (
    isAbsolute(relativePath) ||
    parts.some(
      (part) =>
        part === "" || part === "." || part === ".." || /[\\:]/.test(part) || part.includes("\0"),
    )
  )
    throw new PublishSetupError("PUBLISH_SETUP_PATH");
  const realRoot = await realpath(root);
  let current = realRoot;
  for (const [index, part] of parts.entries()) {
    current = join(current, part);
    const stat = await statOrNull(current);
    if (!stat) break;
    const last = index === parts.length - 1;
    const plain = last ? stat.isFile() && stat.nlink === 1 : stat.isDirectory();
    if (stat.isSymbolicLink() || !plain) throw new PublishSetupError("PUBLISH_SETUP_PATH");
    const inside = relative(realRoot, await realpath(current));
    if (inside === ".." || inside.startsWith(`..${sep}`) || isAbsolute(inside))
      throw new PublishSetupError("PUBLISH_SETUP_PATH");
  }
  return join(realRoot, ...parts);
}

/** Whether a plain file is there, without opening it. */
export async function hasProjectFile(root: string, relativePath: string): Promise<boolean> {
  return (await statOrNull(await projectFile(root, relativePath))) !== null;
}

/** Current text, or null when the file does not exist. */
export async function readProjectFile(root: string, relativePath: string): Promise<string | null> {
  const path = await projectFile(root, relativePath);
  const stat = await statOrNull(path);
  if (!stat) return null;
  if (stat.size > MAX_BYTES) throw new PublishSetupError("PUBLISH_SETUP_PATH");
  return readFile(path, "utf8");
}

/** Replace one file through a sibling temporary file, rechecking the path after folders exist. */
export async function writeProjectFile(
  root: string,
  relativePath: string,
  content: string,
  assertCurrent: () => Promise<void>,
): Promise<void> {
  await assertCurrent();
  await mkdir(dirname(await projectFile(root, relativePath)), { recursive: true });
  const path = await projectFile(root, relativePath);
  const staging = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(staging, content, { encoding: "utf8", flag: "wx" });
    if ((await projectFile(root, relativePath)) !== path)
      throw new PublishSetupError("PUBLISH_SETUP_PATH");
    await assertCurrent();
    await rename(staging, path);
  } finally {
    await rm(staging, { force: true });
  }
}
