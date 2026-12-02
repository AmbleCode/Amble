import { createHash } from "node:crypto";
import { lstat, open, readdir } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";

const IGNORED = new Set([
  "node_modules",
  ".git",
  "bun.lock",
  "bun.lockb",
  "package-lock.json",
  ".gitignore",
]);
const MAX_FILES = 256;
const MAX_BYTES = 1024 * 1024;

async function publicModelCacheRevision(env: NodeJS.ProcessEnv, home: string): Promise<string> {
  // Public model metadata can be much larger than configuration. Track rewrites
  // without reading the regenerable body into the bounded configuration scan.
  const modelCache = path.join(
    env.XDG_CACHE_HOME || path.join(home, ".cache"),
    "opencode",
    "models.json",
  );
  const info = await lstat(modelCache).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return undefined;
    throw error;
  });
  if (info && !info.isFile()) throw new Error("Untracked OpenCode model cache");
  return JSON.stringify([modelCache, info?.size, info?.mtimeMs, info?.ctimeMs]);
}

/** An unknown revision preserves the full reload path. Never expose this private hash. */
export async function openCodeCatalogRevision(
  env: NodeJS.ProcessEnv,
  workspaces: Iterable<string>,
  signal?: AbortSignal,
): Promise<string | undefined> {
  const hash = createHash("sha256");
  const visited = new Set<string>();
  let files = 0;
  let bytes = 0;
  const home = env.OPENCODE_TEST_HOME || homedir();
  const roots = new Set([
    path.join(env.XDG_CONFIG_HOME || path.join(home, ".config"), "opencode"),
    path.join(env.XDG_DATA_HOME || path.join(home, ".local", "share"), "opencode", "auth.json"),
  ]);
  if (env.OPENCODE_CONFIG_DIR) roots.add(env.OPENCODE_CONFIG_DIR);
  if (env.OPENCODE_CONFIG) roots.add(env.OPENCODE_CONFIG);
  for (const workspace of workspaces) {
    for (let directory = path.resolve(workspace); ; directory = path.dirname(directory)) {
      roots.add(path.join(directory, "opencode.json"));
      roots.add(path.join(directory, "opencode.jsonc"));
      roots.add(path.join(directory, ".opencode"));
      if (path.dirname(directory) === directory) break;
    }
  }
  const inspectConfig = (text: string) => {
    // Custom plugins/providers, remote auth and instructions can depend on inputs
    // outside these roots. Retain unconditional reload rather than guess identity.
    // Escaped tokens or JSONC comments can hide an external-input key/value.
    // Keep ambiguous forms on the full reload path rather than parse optimistically.
    if (
      text.includes("\\") ||
      text.includes("/*") ||
      text.includes("//") ||
      /\{file:|"(?:plugins?|provider|instructions|remote_config)"\s*:|"type"\s*:\s*"wellknown"/.test(
        text,
      )
    )
      throw new Error("Untracked OpenCode configuration input");
  };
  async function visit(target: string): Promise<void> {
    signal?.throwIfAborted();
    target = path.resolve(target);
    if (visited.has(target)) return;
    visited.add(target);
    if (++files > MAX_FILES) throw new Error("OpenCode revision budget exceeded");
    hash.update(JSON.stringify(target));
    const info = await lstat(target).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined;
      throw error;
    });
    if (!info) {
      hash.update("missing");
      return;
    }
    if (info.isSymbolicLink()) throw new Error("Untracked OpenCode configuration link");
    if (info.isDirectory()) {
      const entries = (await readdir(target)).filter((name) => !IGNORED.has(name)).sort();
      if (["plugin", "plugins"].includes(path.basename(target).toLowerCase()) && entries.length)
        throw new Error("Untracked OpenCode plugin input");
      for (const entry of entries) await visit(path.join(target, entry));
    } else if (info.isFile()) {
      if (bytes + info.size > MAX_BYTES) throw new Error("OpenCode revision budget exceeded");
      const file = await open(target, "r");
      try {
        const buffer = Buffer.alloc(info.size + 1);
        let bytesRead = 0;
        while (bytesRead < buffer.length) {
          signal?.throwIfAborted();
          const next = await file.read(buffer, bytesRead, buffer.length - bytesRead, bytesRead);
          if (!next.bytesRead) break;
          bytesRead += next.bytesRead;
        }
        bytes += bytesRead;
        if (bytes > MAX_BYTES) throw new Error("OpenCode revision budget exceeded");
        if (bytesRead !== info.size)
          throw new Error("OpenCode configuration changed during inspection");
        const content = buffer.subarray(0, bytesRead);
        inspectConfig(content.toString("utf8"));
        hash.update(JSON.stringify(["file", bytesRead]));
        hash.update(content);
      } finally {
        await file.close();
      }
    } else throw new Error("Untracked OpenCode configuration file");
  }
  try {
    signal?.throwIfAborted();
    const relativePath = [
      "XDG_CONFIG_HOME",
      "XDG_DATA_HOME",
      "XDG_CACHE_HOME",
      "OPENCODE_CONFIG_DIR",
      "OPENCODE_CONFIG",
      "OPENCODE_TEST_HOME",
    ].some((name) => {
      const value = env[name];
      return Boolean(value && !path.isAbsolute(value));
    });
    if (relativePath) return undefined;
    // Include environment substitutions and account/config locations without
    // logging their values or reading any referenced credential file.
    hash.update(
      JSON.stringify(
        Object.entries(env)
          .filter(([, value]) => value !== undefined)
          .sort(),
      ),
    );
    inspectConfig(env.OPENCODE_CONFIG_CONTENT ?? "");
    inspectConfig(env.OPENCODE_AUTH_CONTENT ?? "");
    if (env.OPENCODE_MODELS_PATH || env.OPENCODE_MODELS_URL) return undefined;
    hash.update(await publicModelCacheRevision(env, home));
    for (const root of [...roots].sort()) await visit(root);
    signal?.throwIfAborted();
    return hash.digest("hex");
  } catch {
    signal?.throwIfAborted();
    return undefined;
  }
}
