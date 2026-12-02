import { lstat, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

/** Verify a fixture directory still points inside the resolved OS temp root. */
export async function assertOwnedTempDirectory(
  directory: string,
  prefix: string,
): Promise<boolean> {
  if (!prefix || /[\\/]/u.test(prefix) || prefix === "." || prefix === "..") {
    throw new Error("Owned fixture prefix must be a single path segment");
  }
  const root = await realpath(tmpdir());
  const requested = path.resolve(directory);
  // Owned fixtures are direct children of the OS temp root. A missing parent is
  // therefore a broken fixture path, not an already-removed fixture directory.
  const target = path.join(await realpath(path.dirname(requested)), path.basename(requested));
  const relative = path.relative(root, target);
  if (
    !relative ||
    relative.startsWith(`..${path.sep}`) ||
    relative === ".." ||
    path.isAbsolute(relative) ||
    !path.basename(target).startsWith(prefix)
  ) {
    throw new Error(`Refusing to remove directory outside owned fixture scope: ${target}`);
  }
  let stat;
  try {
    stat = await lstat(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
  if (!stat.isDirectory() || stat.isSymbolicLink() || (await realpath(target)) !== target) {
    throw new Error(`Refusing to remove changed fixture directory: ${target}`);
  }
  return true;
}

/** Remove only a directory created by this fixture below the resolved OS temp root. */
export async function removeOwnedTempDirectory(directory: string, prefix: string): Promise<void> {
  if (!(await assertOwnedTempDirectory(directory, prefix))) return;
  const requested = path.resolve(directory);
  const target = path.join(await realpath(path.dirname(requested)), path.basename(requested));
  await rm(target, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
