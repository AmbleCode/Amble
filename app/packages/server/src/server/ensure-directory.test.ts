import { stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import { ensureDirectory, type EnsureDirectoryFileSystem } from "./ensure-directory.js";
import { createTempDir, removeTempDir } from "../test-utils/temp-dir.js";

describe("ensureDirectory", () => {
  let directory: string;

  beforeEach(async () => {
    directory = await createTempDir("paseo-ensure-directory-", { cleanup: "manual" });
  });

  afterEach(async () => {
    await removeTempDir(directory);
  });

  test("creates a missing nested directory", async () => {
    const nested = path.join(directory, "nested", "child");

    await ensureDirectory(nested);

    expect((await stat(nested)).isDirectory()).toBe(true);
  });

  test("leaves an existing directory in place", async () => {
    await expect(ensureDirectory(directory)).resolves.toBeUndefined();

    expect((await stat(directory)).isDirectory()).toBe(true);
  });

  test("rejects an existing file", async () => {
    const file = path.join(directory, "file");
    await writeFile(file, "");

    await expect(ensureDirectory(file)).rejects.toThrow();
  });

  test("preserves non-ENOENT stat errors", async () => {
    const error = Object.assign(new Error("permission denied"), { code: "EACCES" });
    const created: string[] = [];
    const fileSystem: EnsureDirectoryFileSystem = {
      stat: vi.fn().mockRejectedValueOnce(error),
      mkdir: vi.fn(async (target: string) => {
        created.push(target);
      }),
    };

    await expect(ensureDirectory("/does-not-matter", fileSystem)).rejects.toBe(error);
    expect(created).toEqual([]);
  });

  // `mkdir(recursive: true)` throws EPERM for an existing drive root on Windows.
  test.runIf(process.platform === "win32")("accepts an existing filesystem root", async () => {
    await expect(ensureDirectory(path.parse(process.cwd()).root)).resolves.toBeUndefined();
  });
});
