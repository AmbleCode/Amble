import { afterEach, expect, test } from "vitest";
import { mkdir, writeFile, symlink, link } from "node:fs/promises";
import path from "node:path";
import { assertGitMetadataChildren, DEFAULT_GIT_METADATA_LIMITS } from "./metadata-authority.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await removeTempDir(root);
});
async function fixture() {
  const root = await createTempDir("amble-git-metadata-", { cleanup: "manual" });
  roots.push(root);
  return root;
}
test.each(["refs/heads", "logs/refs", "objects"])(
  "escaping metadata directory %s is denied before any foreign file read",
  async (relative) => {
    const root = await fixture(),
      foreign = await fixture();
    await writeFile(path.join(foreign, "private"), "private content");
    await mkdir(path.dirname(path.join(root, relative)), { recursive: true });
    await symlink(
      foreign,
      path.join(root, relative),
      process.platform === "win32" ? "junction" : "dir",
    );
    await expect(assertGitMetadataChildren(root)).rejects.toThrow("GIT_TOOLS_METADATA_DENIED");
  },
);
test.each(["index", "config", "logs/HEAD"])(
  "mutable metadata hardlink %s cannot alias a foreign file",
  async (relative) => {
    const root = await fixture(),
      foreign = await fixture();
    await writeFile(path.join(foreign, "private"), "private content");
    await mkdir(path.dirname(path.join(root, relative)), { recursive: true });
    await link(path.join(foreign, "private"), path.join(root, relative));
    await expect(assertGitMetadataChildren(root)).rejects.toThrow("GIT_TOOLS_METADATA_DENIED");
  },
);
test.each(["alternates", "http-alternates"])(
  "object-store %s cannot borrow outside data",
  async (file) => {
    const root = await fixture(),
      foreign = await fixture();
    await mkdir(path.join(root, "objects", "info"), { recursive: true });
    await writeFile(
      path.join(root, "objects", "info", file),
      file === "alternates" ? foreign + "\n" : "https://example.invalid/foreign\n",
    );
    await expect(assertGitMetadataChildren(root)).rejects.toThrow("GIT_TOOLS_METADATA_DENIED");
  },
);
test("in-anchor metadata and immutable object hardlinks retain ordinary Git ownership", async () => {
  const root = await fixture(),
    foreign = await fixture();
  await mkdir(path.join(root, "objects", "aa"), { recursive: true });
  await writeFile(path.join(foreign, "object"), "immutable");
  await link(path.join(foreign, "object"), path.join(root, "objects", "aa", "object"));
  await expect(assertGitMetadataChildren(root)).resolves.toBeUndefined();
});
test("metadata traversal is bounded and cancelable", async () => {
  const root = await fixture();
  let directory = root;
  for (let i = 0; i < 66; i++) {
    directory = path.join(directory, "d");
    await mkdir(directory);
  }
  await expect(assertGitMetadataChildren(root)).rejects.toThrow("GIT_TOOLS_METADATA_LIMIT");
  const controller = new AbortController();
  controller.abort();
  await expect(assertGitMetadataChildren(root, controller.signal)).rejects.toThrow(
    "GIT_TOOLS_METADATA_DENIED",
  );
});

test.each([
  `modules/library/objects/ab/${"c".repeat(38)}`,
  `modules/group/library/objects/ab/${"c".repeat(62)}`,
  `modules/library/objects/pack/pack-${"c".repeat(40)}.pack`,
  `modules/library/objects/pack/pack-${"c".repeat(64)}.idx`,
])("absorbed immutable object hardlink %s retains local clone ownership", async (relative) => {
  const root = await fixture(),
    foreign = await fixture();
  await writeFile(path.join(foreign, "object"), "immutable fixture");
  await mkdir(path.dirname(path.join(root, relative)), { recursive: true });
  await link(path.join(foreign, "object"), path.join(root, relative));
  await expect(assertGitMetadataChildren(root)).resolves.toBeUndefined();
});

test.each([
  "config",
  "index",
  "refs/heads/main",
  "objects/config",
  "objects/info/alternates",
  "objects/pack/fake.pack",
])("absorbed mutable or non-object hardlink %s remains denied", async (relative) => {
  const root = await fixture(),
    foreign = await fixture();
  await writeFile(path.join(foreign, "private"), "mutable fixture");
  const target = path.join(root, "modules", "library", relative);
  await mkdir(path.dirname(target), { recursive: true });
  await link(path.join(foreign, "private"), target);
  await expect(assertGitMetadataChildren(root)).rejects.toThrow("GIT_TOOLS_METADATA_DENIED");
});

const small = { maxEntries: 40, maxObjectEntries: 500, maxMilliseconds: 30_000 };
async function looseObjects(root: string, count: number) {
  for (let i = 0; i < count; i++) {
    const fanout = path.join(root, "objects", (i % 16).toString(16).padStart(2, "0"));
    await mkdir(fanout, { recursive: true });
    await writeFile(path.join(fanout, `${"a".repeat(30)}${i.toString(16).padStart(8, "0")}`), "x");
  }
}

test("many loose objects use the object budget, not the mutable metadata budget", async () => {
  const root = await fixture();
  await looseObjects(root, 200);
  await expect(assertGitMetadataChildren(root, undefined, small)).resolves.toBeUndefined();
});

test("the object budget and the mutable budget each fail closed", async () => {
  const objects = await fixture();
  await looseObjects(objects, 300);
  await expect(
    assertGitMetadataChildren(objects, undefined, { ...small, maxObjectEntries: 100 }),
  ).rejects.toThrow("GIT_TOOLS_METADATA_LIMIT");
  const refs = await fixture();
  await mkdir(path.join(refs, "refs", "tags"), { recursive: true });
  for (let i = 0; i < 60; i++) await writeFile(path.join(refs, "refs", "tags", `t${i}`), "x");
  await expect(assertGitMetadataChildren(refs, undefined, small)).rejects.toThrow(
    "GIT_TOOLS_METADATA_LIMIT",
  );
  await expect(
    assertGitMetadataChildren(refs, undefined, DEFAULT_GIT_METADATA_LIMITS),
  ).resolves.toBeUndefined();
});

test("many linked worktrees and branches stay inside the default budget", async () => {
  const root = await fixture();
  for (let i = 0; i < 150; i++) {
    const dir = path.join(root, "worktrees", `w${i}`);
    await mkdir(dir, { recursive: true });
    for (const f of ["HEAD", "commondir", "gitdir", "index", "ORIG_HEAD"])
      await writeFile(path.join(dir, f), "x");
  }
  await mkdir(path.join(root, "refs", "heads"), { recursive: true });
  for (let i = 0; i < 150; i++) await writeFile(path.join(root, "refs", "heads", `b${i}`), "x");
  await expect(assertGitMetadataChildren(root)).resolves.toBeUndefined();
});

test("a link inside the object fan-out is still denied", async () => {
  const root = await fixture(),
    foreign = await fixture();
  await mkdir(path.join(root, "objects", "aa"), { recursive: true });
  await symlink(
    foreign,
    path.join(root, "objects", "aa", "escape"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await expect(assertGitMetadataChildren(root, undefined, small)).rejects.toThrow(
    "GIT_TOOLS_METADATA_DENIED",
  );
});

test("an exhausted time budget fails closed", async () => {
  const root = await fixture();
  await looseObjects(root, 20);
  await expect(
    assertGitMetadataChildren(root, undefined, { ...small, maxMilliseconds: -1 }),
  ).rejects.toThrow("GIT_TOOLS_METADATA_LIMIT");
});
