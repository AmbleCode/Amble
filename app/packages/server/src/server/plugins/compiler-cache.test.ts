import { utimes, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readCompiledBundle, writeCompiledBundle } from "./compiler-cache.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";

describe("compiled plugin bundle cache", () => {
  let root: string;
  beforeEach(async () => {
    root = await createTempDir("plugin-cache-", { cleanup: "manual" });
  });
  afterEach(async () => {
    await removeTempDir(root);
  });

  async function store(salt: string) {
    const source = path.join(root, "index.ts");
    await writeFile(source, "export default 1;");
    const cache = { directory: path.join(root, "cache"), salt };
    await writeCompiledBundle({
      cache,
      entryPath: source,
      target: "server",
      inputPaths: ["index.ts"],
      workingDirectory: root,
      output: "BUNDLE",
    });
    return { source, cache };
  }

  it("serves the saved bundle while inputs are unchanged", async () => {
    const { source, cache } = await store("v1");
    expect(await readCompiledBundle(cache, source, "server")).toBe("BUNDLE");
  });

  it("misses when an input changes", async () => {
    const { source, cache } = await store("v1");
    await writeFile(source, "export default 22;");
    await utimes(source, new Date(), new Date(Date.now() + 5000));
    expect(await readCompiledBundle(cache, source, "server")).toBeNull();
  });

  it("misses when the salt changes or there is no cache", async () => {
    const { source, cache } = await store("v1");
    expect(await readCompiledBundle({ ...cache, salt: "v2" }, source, "server")).toBeNull();
    expect(await readCompiledBundle(undefined, source, "server")).toBeNull();
    expect(await readCompiledBundle(cache, source, "client")).toBeNull();
  });
});
