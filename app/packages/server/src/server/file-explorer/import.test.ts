import { mkdir, readFile, writeFile, symlink } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { promises as importFs } from "node:fs";
import { importExplorerFile } from "./service.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";
const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
});
async function fixture() {
  const root = await createTempDir("amble-import-", { cleanup: "manual" });
  roots.push(root);
  const input = {
    root,
    relativePath: "asset.bin",
    contentBase64: Buffer.from([0, 255, 128, 1]).toString("base64"),
    expectedRevision: null as string | null,
    authorizeWrite: async () => true,
  };
  return { root, input };
}
test("copies exact binary bytes into a selected directory and refuses unreviewed replacement", async () => {
  const { root, input } = await fixture();
  await mkdir(join(root, "nested"));
  input.relativePath = "nested/asset.bin";
  expect((await importExplorerFile(input)).status).toBe("imported");
  expect(await readFile(join(root, input.relativePath))).toEqual(Buffer.from([0, 255, 128, 1]));
  const exists = await importExplorerFile({ ...input, contentBase64: "Yg==" });
  expect(exists.status).toBe("exists");
  expect(
    (
      await importExplorerFile({
        ...input,
        contentBase64: "Yg==",
        expectedRevision: exists.revision,
      })
    ).status,
  ).toBe("imported");
  expect(await readFile(join(root, input.relativePath), "utf8")).toBe("b");
});
test("changed files and concurrent creates cannot be overwritten", async () => {
  const { root, input } = await fixture();
  await importExplorerFile(input);
  const exists = await importExplorerFile(input);
  await writeFile(join(root, input.relativePath), "changed");
  expect((await importExplorerFile({ ...input, expectedRevision: exists.revision })).status).toBe(
    "conflict",
  );
  expect(await readFile(join(root, input.relativePath), "utf8")).toBe("changed");
  const results = await Promise.all([
    importExplorerFile({ ...input, relativePath: "new.bin" }),
    importExplorerFile({ ...input, relativePath: "new.bin" }),
  ]);
  expect(results.map((r) => r.status).sort()).toEqual(["exists", "imported"]);
});
test("denies traversal, Windows special names, malformed content and oversized bytes", async () => {
  const { input } = await fixture();
  for (const relativePath of [
    "../escape",
    "nested/../../escape",
    "C:/outside",
    "NUL.txt",
    "bad\\file",
    "trailing.",
  ])
    expect((await importExplorerFile({ ...input, relativePath })).status).toBe("error");
  expect((await importExplorerFile({ ...input, contentBase64: "!!!" })).error).toBe(
    "FILE_IMPORT_INVALID_CONTENT",
  );
  expect(
    (
      await importExplorerFile({
        ...input,
        contentBase64: Buffer.alloc(8 * 1024 * 1024 + 1).toString("base64"),
      })
    ).status,
  ).toBe("error");
});
test("revocation before commit leaves no destination or temporary file", async () => {
  const { root, input } = await fixture();
  let calls = 0;
  expect(
    (await importExplorerFile({ ...input, authorizeWrite: async () => ++calls === 1 })).error,
  ).toBe("FILE_IMPORT_DENIED");
  const { readdir } = await import("node:fs/promises");
  expect(await readdir(root)).toEqual([]);
});
test("denies symlink destination and directory escape", async () => {
  const { root, input } = await fixture();
  const outside = await fixture();
  await symlink(
    outside.root,
    join(root, "outside"),
    process.platform === "win32" ? "junction" : "dir",
  );
  expect((await importExplorerFile({ ...input, relativePath: "outside/asset.bin" })).status).toBe(
    "error",
  );
  if (process.platform !== "win32") {
    await writeFile(join(root, "original"), "keep");
    await symlink(join(root, "original"), join(root, "asset.bin"));
    expect((await importExplorerFile(input)).status).toBe("error");
    expect(await readFile(join(root, "original"), "utf8")).toBe("keep");
  }
});

test("exact decoded 8 MiB imports, but same-length base64 with an extra byte is denied", async () => {
  const { root, input } = await fixture();
  const exact = Buffer.alloc(8 * 1024 * 1024, 255);
  expect(
    (await importExplorerFile({ ...input, contentBase64: exact.toString("base64") })).status,
  ).toBe("imported");
  expect((await readFile(join(root, input.relativePath))).equals(exact)).toBe(true);
  const oversized = Buffer.alloc(exact.length + 1);
  expect(oversized.toString("base64").length).toBe(exact.toString("base64").length);
  expect(
    (
      await importExplorerFile({
        ...input,
        relativePath: "oversized.bin",
        contentBase64: oversized.toString("base64"),
      })
    ).error,
  ).toBe("FILE_IMPORT_TOO_LARGE");
  await expect(readFile(join(root, "oversized.bin"))).rejects.toThrow();
});
test("filesystem without hard links fails closed and removes staging bytes", async () => {
  const { root, input } = await fixture();
  const unsupported = vi
    .spyOn(importFs, "link")
    .mockRejectedValue(Object.assign(new Error("unsupported"), { code: "ENOTSUP" }));
  try {
    expect((await importExplorerFile(input)).error).toBe("FILE_IMPORT_FAILED");
    expect(await importFs.readdir(root)).toEqual([]);
  } finally {
    unsupported.mockRestore();
  }
});
