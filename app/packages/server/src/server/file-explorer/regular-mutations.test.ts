import { afterEach, expect, test } from "vitest";
import { writeFile, readFile, mkdir, symlink, link } from "node:fs/promises";
import path from "node:path";
import {
  assertDeveloperHistoricalSourceAccess,
  deleteRegularExplorerFile,
  getExplorerFileVersion,
  importExplorerFile,
} from "./service.js";
import { createTempDir, removeTempDir } from "../../test-utils/temp-dir.js";
const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
});
async function fixture() {
  const root = await createTempDir("amble-regular-files-", { cleanup: "manual" });
  roots.push(root);
  return root;
}
test("source owner admits absent regular historical paths while retaining exclusions and ancestors", async () => {
  const root = await fixture();
  await expect(
    assertDeveloperHistoricalSourceAccess({ root, relativePath: "gone/a.ts" }),
  ).resolves.toBeUndefined();
  for (const relativePath of [
    ".env",
    "credential.ts",
    "../a.ts",
    "a.ts:stream",
    "a.ts.",
    ".git/config",
  ])
    await expect(assertDeveloperHistoricalSourceAccess({ root, relativePath })).rejects.toThrow();
  const outside = await fixture();
  await mkdir(path.join(outside, "nested"));
  await symlink(
    outside,
    path.join(root, "redirect"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await expect(
    assertDeveloperHistoricalSourceAccess({ root, relativePath: "redirect/nested/a.ts" }),
  ).rejects.toThrow();
});
test("existing authorized import creates only missing regular file and retains collision bytes", async () => {
  const root = await fixture();
  const input = {
    root,
    relativePath: "a.txt",
    expectedRevision: null,
    contentBase64: Buffer.from("chosen\n").toString("base64"),
    authorizeWrite: async () => true,
  };
  expect((await importExplorerFile(input)).status).toBe("imported");
  expect(
    (
      await importExplorerFile({
        ...input,
        contentBase64: Buffer.from("overwrite").toString("base64"),
      })
    ).status,
  ).toBe("exists");
  expect(await readFile(path.join(root, "a.txt"), "utf8")).toBe("chosen\n");
});
test("regular deletion checks revision and authority, never recurses or follows links", async () => {
  const root = await fixture();
  await writeFile(path.join(root, "a.txt"), "original");
  const version = await getExplorerFileVersion({ root, relativePath: "a.txt" });
  if (version.status !== "ready") throw new Error("fixture version");
  await writeFile(path.join(root, "a.txt"), "changed bytes");
  expect(
    (
      await deleteRegularExplorerFile({
        root,
        relativePath: "a.txt",
        expectedRevision: version.revision,
        authorizeWrite: async () => true,
      })
    ).status,
  ).toBe("conflict");
  const fresh = await getExplorerFileVersion({ root, relativePath: "a.txt" });
  if (fresh.status !== "ready") throw new Error("fixture version");
  let calls = 0;
  expect(
    (
      await deleteRegularExplorerFile({
        root,
        relativePath: "a.txt",
        expectedRevision: fresh.revision,
        authorizeWrite: async () => ++calls === 1,
      })
    ).status,
  ).toBe("denied");
  await mkdir(path.join(root, "dir"));
  await writeFile(path.join(root, "dir", "keep.txt"), "keep");
  expect(
    (
      await deleteRegularExplorerFile({
        root,
        relativePath: "dir",
        expectedRevision: fresh.revision,
        authorizeWrite: async () => true,
      })
    ).status,
  ).toBe("denied");
  await link(path.join(root, "a.txt"), path.join(root, "alias.txt"));
  expect(
    (
      await deleteRegularExplorerFile({
        root,
        relativePath: "alias.txt",
        expectedRevision: fresh.revision,
        authorizeWrite: async () => true,
      })
    ).status,
  ).toBe("denied");
  expect(await readFile(path.join(root, "dir", "keep.txt"), "utf8")).toBe("keep");
});
test("regular deletion retains an edit made during final authorization and permits exact current revision", async () => {
  const root = await fixture();
  await writeFile(path.join(root, "a.txt"), "one");
  let version = await getExplorerFileVersion({ root, relativePath: "a.txt" });
  if (version.status !== "ready") throw new Error("fixture version");
  let count = 0;
  expect(
    (
      await deleteRegularExplorerFile({
        root,
        relativePath: "a.txt",
        expectedRevision: version.revision,
        authorizeWrite: async () => {
          if (++count === 2) await writeFile(path.join(root, "a.txt"), "external replacement");
          return true;
        },
      })
    ).status,
  ).toBe("conflict");
  expect(await readFile(path.join(root, "a.txt"), "utf8")).toBe("external replacement");
  version = await getExplorerFileVersion({ root, relativePath: "a.txt" });
  if (version.status !== "ready") throw new Error("fixture version");
  expect(
    (
      await deleteRegularExplorerFile({
        root,
        relativePath: "a.txt",
        expectedRevision: version.revision,
        authorizeWrite: async () => true,
      })
    ).status,
  ).toBe("deleted");
});
