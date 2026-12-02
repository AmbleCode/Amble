import { createHash } from "node:crypto";
import { existsSync, watch } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

function isRuntimeInput(file) {
  return (
    /\.(?:tsx?|jsx?|mjs|cjs|json)$/.test(file) &&
    !/(?:\.test\.|\.spec\.|\.d\.ts$|\.timestamp-)/.test(file)
  );
}

async function fingerprint(file) {
  try {
    return createHash("sha256")
      .update(await readFile(file))
      .digest("hex");
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

export async function createDevelopmentInputWatcher({ foundationRoot, onChange, onError }) {
  const server = path.join(foundationRoot, "packages/server");
  const directories = [
    path.join(server, "src"),
    path.join(server, "scripts"),
    ...["protocol", "client", "highlight", "plugin", "relay"].map((name) =>
      path.join(foundationRoot, "packages", name, "dist"),
    ),
  ].filter(existsSync);
  const fingerprints = new Map();
  const pending = new Map();
  const watchers = [];
  let ready = false;
  let disposed = false;

  async function changed(file) {
    pending.delete(file);
    if (disposed) return;
    try {
      const next = await fingerprint(file);
      if (disposed || fingerprints.get(file) === next) return;
      fingerprints.set(file, next);
      onChange(path.relative(foundationRoot, file));
    } catch (error) {
      if (!disposed) onError(error);
    }
  }

  function schedule(file) {
    if (!ready || disposed || !isRuntimeInput(file)) return;
    clearTimeout(pending.get(file));
    pending.set(
      file,
      setTimeout(() => void changed(file), 150),
    );
  }

  async function seed(directory, recursive = true) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (recursive && entry.isDirectory()) await seed(file);
      else if (
        entry.isFile() &&
        isRuntimeInput(file) &&
        (recursive || /^tsconfig.*\.json$/.test(entry.name))
      )
        fingerprints.set(file, await fingerprint(file));
    }
  }

  const dispose = () => {
    disposed = true;
    for (const watcher of watchers) watcher.close();
    for (const timer of pending.values()) clearTimeout(timer);
    pending.clear();
    fingerprints.clear();
  };
  try {
    for (const directory of directories)
      watchers.push(
        watch(directory, { recursive: true }, (_event, file) => {
          if (file) schedule(path.join(directory, String(file)));
        }),
      );
    watchers.push(
      watch(server, (_event, file) => {
        if (file && /^tsconfig[^/\\]*\.json$/.test(String(file)))
          schedule(path.join(server, String(file)));
      }),
    );
    for (const watcher of watchers) watcher.on("error", onError);
    for (const directory of directories) await seed(directory);
    await seed(server, false);
    ready = true;
    return dispose;
  } catch (error) {
    dispose();
    throw error;
  }
}
