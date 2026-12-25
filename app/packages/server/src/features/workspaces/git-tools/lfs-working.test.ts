import path from "node:path";
import { realpath, writeFile, rm, mkdir, symlink, rename, link } from "node:fs/promises";
import { createHash } from "node:crypto";
import { afterEach, expect, test, vi } from "vitest";
import * as gateway from "../../../server/file-explorer/service.js";
import { observeLfsWorking, LFS_REQUEST_HASH_LIMIT } from "./lfs-working.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const cleanups: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const root of cleanups.splice(0)) await removeTempDir(root);
});
async function fixture(bytes = Buffer.from("payload")) {
  const root = await realpath(await createTempDir("amble-lfs-working-", { cleanup: "manual" }));
  cleanups.push(root);
  await writeFile(path.join(root, "safe.txt"), bytes);
  const controller = new AbortController();
  const input = {
    root,
    relativePath: "safe.txt",
    signal: controller.signal,
    remainingHashBytes: LFS_REQUEST_HASH_LIMIT,
    admit: async () => {},
  };
  return { root, input, controller };
}

test("hashes complete actual bytes and preserves valid noncanonical pointer observations", async () => {
  const bytes = Buffer.from(
    `version https://git-lfs.github.com/spec/v1\r\noid sha256:${"a".repeat(64)}\r\nsize 7\r\n`,
  );
  const f = await fixture(bytes);
  const result = await observeLfsWorking(f.input);
  expect(result.fact).toMatchObject({
    kind: "file",
    hashStatus: "complete",
    byteLength: String(bytes.length),
    completeSha256: createHash("sha256").update(bytes).digest("hex"),
    pointer: { kind: "pointer", canonical: false, oid: "a".repeat(64), size: "7" },
  });
  expect(result.hashedBytes).toBe(bytes.length);
});

test("zero bytes have the exact complete empty digest even at zero remaining allowance", async () => {
  const f = await fixture(Buffer.alloc(0));
  const result = await observeLfsWorking({ ...f.input, remainingHashBytes: 0 });
  expect(result.fact).toMatchObject({
    byteLength: "0",
    pointer: { kind: "empty" },
    hashStatus: "complete",
    completeSha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
  });
});

test("a request allowance cannot turn a prefix into a complete hash", async () => {
  const f = await fixture();
  const result = await observeLfsWorking({ ...f.input, remainingHashBytes: 2 });
  expect(result.fact).toMatchObject({
    kind: "file",
    hashStatus: "bounded",
    completeSha256: null,
    pointer: { kind: "unverified-pointer", reason: "incomplete" },
  });
  expect(result.hashedBytes).toBe(0);
});

test("missing and nonregular entries are observed without following them", async () => {
  const f = await fixture();
  await rm(path.join(f.root, "safe.txt"));
  expect((await observeLfsWorking(f.input)).fact).toEqual({ kind: "absent" });
  await mkdir(path.join(f.root, "safe.txt"));
  expect((await observeLfsWorking(f.input)).fact).toEqual({ kind: "non-regular" });
});

test("refuses directory aliases and hardlinked regular contents", async () => {
  const f = await fixture();
  await mkdir(path.join(f.root, "target"));
  await symlink(
    path.join(f.root, "target"),
    path.join(f.root, "alias"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await expect(
    observeLfsWorking({ ...f.input, relativePath: "alias/missing.txt" }),
  ).rejects.toThrow("LFS_PATH_DENIED");
  await link(path.join(f.root, "safe.txt"), path.join(f.root, "linked.txt"));
  await expect(observeLfsWorking(f.input)).rejects.toThrow("LFS_PATH_DENIED");
});

test("detects replacement after opening rather than publishing old-handle bytes", async () => {
  const f = await fixture();
  let calls = 0;
  f.input.admit = async () => {
    if (++calls !== 2) return;
    await rename(path.join(f.root, "safe.txt"), path.join(f.root, "old.txt"));
    await writeFile(path.join(f.root, "safe.txt"), "changed");
  };
  await expect(observeLfsWorking(f.input)).rejects.toThrow("LFS_SOURCE_CHANGED");
});

test("aborts during an open read and drains its handle before returning", async () => {
  const f = await fixture();
  const original = gateway.openDownloadFile;
  let closed = false;
  vi.spyOn(gateway, "openDownloadFile").mockImplementation(async (params) => {
    const opened = await original(params);
    const close = opened.handle.close.bind(opened.handle);
    vi.spyOn(opened.handle, "close").mockImplementation(async () => {
      await close();
      closed = true;
    });
    return opened;
  });
  let calls = 0;
  f.input.admit = async () => {
    if (++calls === 2) f.controller.abort();
  };
  await expect(observeLfsWorking(f.input)).rejects.toThrow("LFS_DENIED");
  expect(closed).toBe(true);
  await rename(path.join(f.root, "safe.txt"), path.join(f.root, "retired.txt"));
});

test("late live authority withdrawal cannot return a complete observation", async () => {
  const f = await fixture();
  let calls = 0;
  f.input.admit = async () => {
    if (++calls === 3) throw new Error("GIT_TOOLS_DENIED");
  };
  await expect(observeLfsWorking(f.input)).rejects.toThrow("GIT_TOOLS_DENIED");
});
