import { mkdir, rm, writeFile } from "node:fs/promises";
import { basename, isAbsolute, join } from "node:path";
import { afterEach, expect, test } from "vitest";
import { shortPath } from "../test-utils/short-path.js";
import { watchablePath, watchDirectory } from "./watch-directory.js";
import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";

const parents: string[] = [];

afterEach(async () => {
  await Promise.all(parents.splice(0).map((parent) => removeTempDir(parent)));
});

async function createWatchedDirectory(): Promise<string> {
  const parent = await createTempDir("paseo-watch-directory-", { cleanup: "manual" });
  parents.push(parent);
  const directory = join(parent, "watched");
  await mkdir(directory);
  return directory;
}

function errorCode(error: Error): unknown {
  return "code" in error ? error.code : undefined;
}

// macOS starts delivering FSEvents asynchronously after the watch opens, so the
// file is rewritten on every poll until an event names it.
async function writeUntilReported(file: string, isReported: () => boolean): Promise<void> {
  await expect
    .poll(async () => {
      await writeFile(file, String(Date.now()));
      return isReported();
    })
    .toBe(true);
}

test.each([false, true])(
  "reports a new child by its relative name (recursive: %s)",
  async (recursive) => {
    const directory = await createWatchedDirectory();
    const filenames: Array<string | null> = [];
    const errors: Error[] = [];
    const watcher = watchDirectory(directory, { recursive }, (_eventType, filename) => {
      filenames.push(filename);
    });
    watcher.on("error", (error) => errors.push(error));
    try {
      await writeUntilReported(join(directory, "created.txt"), () =>
        filenames.includes("created.txt"),
      );

      expect(errors).toEqual([]);
    } finally {
      watcher.close();
    }
  },
);

test.runIf(process.platform === "darwin")(
  "keeps watching the filesystem root, where children are reported by absolute path",
  async () => {
    const parent = await createTempDir("paseo-watch-directory-", { cleanup: "manual" });
    parents.push(parent);
    const marker = join(parent, "marker.txt");
    const filenames: Array<string | null> = [];
    const errors: Error[] = [];
    const watcher = watchDirectory("/", { recursive: true }, (_eventType, filename) => {
      filenames.push(filename);
    });
    watcher.on("error", (error) => errors.push(error));
    try {
      await writeUntilReported(marker, () =>
        filenames.some(
          (filename) =>
            filename !== null && filename.endsWith(join(basename(parent), "marker.txt")),
        ),
      );

      expect(errors).toEqual([]);
    } finally {
      watcher.close();
    }
  },
);

test.runIf(process.platform === "win32").each([false, true])(
  "reports removal of the watched directory once as a missing path and stops (recursive: %s)",
  async (recursive) => {
    const directory = await createWatchedDirectory();
    const filenames: Array<string | null> = [];
    const errors: Error[] = [];
    const removed = Promise.withResolvers<void>();
    const watcher = watchDirectory(directory, { recursive }, (_eventType, filename) => {
      filenames.push(filename);
    });
    watcher.on("error", (error) => {
      errors.push(error);
      removed.resolve();
    });
    try {
      await rm(directory, { recursive: true });
      await removed.promise;
      const deliveredByRemoval = filenames.length;
      await new Promise((resolve) => setTimeout(resolve, 100));

      expect(errors.map(errorCode)).toEqual(["ENOENT"]);
      expect(filenames).toHaveLength(deliveredByRemoval);
      expect(filenames.filter((filename) => filename !== null && isAbsolute(filename))).toEqual([]);
    } finally {
      watcher.close();
    }
  },
);

// A regression here aborts the test worker rather than failing an assertion.
test.runIf(process.platform === "win32").for([false, true])(
  "watches a directory named by its 8.3 short path (recursive: %s)",
  async (recursive, context) => {
    const directory = join(await createWatchedDirectory(), "long directory name");
    await mkdir(directory);
    const short = shortPath(directory);
    context.skip(short === directory, "this volume does not generate 8.3 names");
    const filenames: Array<string | null> = [];
    const watcher = watchDirectory(
      await watchablePath(short),
      { recursive },
      (_eventType, filename) => {
        filenames.push(filename);
      },
    );
    try {
      await writeUntilReported(join(short, "created.txt"), () => filenames.includes("created.txt"));
    } finally {
      watcher.close();
    }
  },
);

test.runIf(process.platform === "win32")(
  "expands the existing part of a short path to a missing directory",
  async (context) => {
    const directory = join(await createWatchedDirectory(), "long directory name");
    await mkdir(directory);
    const short = shortPath(directory);
    context.skip(short === directory, "this volume does not generate 8.3 names");

    const resolved = await watchablePath(join(short, "not yet"));

    expect(resolved).toBe(join(await watchablePath(directory), "not yet"));
  },
);
