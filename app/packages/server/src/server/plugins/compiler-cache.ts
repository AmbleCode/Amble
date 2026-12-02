import { createHash } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * On-disk cache for compiled plugin bundles. Compiling every built-in plugin and add-on with esbuild
 * on each boot delayed the daemon accepting connections; an unchanged plugin now reuses its last
 * bundle. An entry is valid only while every bundled input file keeps its size and modification
 * time, and the salt (the product version) matches. Any miss, mismatch or read failure compiles
 * normally, so the cache can never serve a stale bundle for a changed source.
 */
export interface CompileCache {
  directory: string;
  salt: string;
}

interface CacheInput {
  path: string;
  size: number;
  mtimeMs: number;
}

interface CacheEntry {
  salt: string;
  inputs: CacheInput[];
  output: string;
}

function entryFile(cache: CompileCache, entryPath: string, target: string): string {
  const key = createHash("sha256").update(`${entryPath}\0${target}`).digest("hex").slice(0, 40);
  return path.join(cache.directory, `${key}.json`);
}

async function unchanged(inputs: readonly CacheInput[]): Promise<boolean> {
  for (const input of inputs) {
    const info = await stat(input.path).catch(() => null);
    if (!info || info.size !== input.size || info.mtimeMs !== input.mtimeMs) return false;
  }
  return true;
}

export async function readCompiledBundle(
  cache: CompileCache | undefined,
  entryPath: string,
  target: string,
): Promise<string | null> {
  if (!cache) return null;
  try {
    const entry = JSON.parse(
      await readFile(entryFile(cache, entryPath, target), "utf8"),
    ) as CacheEntry;
    if (entry.salt !== cache.salt || typeof entry.output !== "string") return null;
    if (entry.inputs.length === 0 || !(await unchanged(entry.inputs))) return null;
    return entry.output;
  } catch {
    return null;
  }
}

/** Best effort: a failed write only costs the next boot a recompile. */
export async function writeCompiledBundle(input: {
  cache: CompileCache | undefined;
  entryPath: string;
  target: string;
  /** Bundled input paths as reported by esbuild, relative to `workingDirectory`. */
  inputPaths: readonly string[];
  workingDirectory: string;
  output: string;
}): Promise<void> {
  if (!input.cache) return;
  try {
    const inputs: CacheInput[] = [];
    for (const relative of input.inputPaths) {
      const absolute = path.resolve(input.workingDirectory, relative);
      const info = await stat(absolute);
      inputs.push({ path: absolute, size: info.size, mtimeMs: info.mtimeMs });
    }
    const target = entryFile(input.cache, input.entryPath, input.target);
    await mkdir(input.cache.directory, { recursive: true });
    const temporary = `${target}.${process.pid}.tmp`;
    const entry: CacheEntry = { salt: input.cache.salt, inputs, output: input.output };
    await writeFile(temporary, JSON.stringify(entry));
    await rename(temporary, target);
  } catch {
    // Ignore: caching is an optimization.
  }
}
