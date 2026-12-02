import { mkdtemp, writeFile, readFile, rm, symlink } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import { copyPinnedArtifact, logicalEntryHash, ENTRY_LIMIT } from "./artifact-io.js";

const directories: string[] = [];
async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), "replay-artifact-test-"));
  directories.push(root);
  const source = path.join(root, "source.bin");
  const destination = path.join(root, "snapshot.bin");
  const bytes = Buffer.from("bounded artifact\n");
  await writeFile(source, bytes);
  return {
    root,
    source,
    destination,
    bytes,
    hash: createHash("sha256").update(bytes).digest("hex"),
  };
}
afterEach(async () => {
  for (const root of directories.splice(0)) await rm(root, { recursive: true, force: true });
});

describe("bounded replay artifact I/O", () => {
  it("copies exactly pinned bytes to an exclusive private snapshot", async () => {
    const { source, destination, bytes, hash } = await fixture();
    await copyPinnedArtifact(source, destination, hash, new AbortController().signal);
    expect(await readFile(destination)).toEqual(bytes);
    await expect(
      copyPinnedArtifact(source, destination, hash, new AbortController().signal),
    ).rejects.toThrow();
    expect(await readFile(destination)).toEqual(bytes);
  });
  it("rejects wrong bytes and aborted reads", async () => {
    const { source, destination } = await fixture();
    await expect(
      copyPinnedArtifact(source, destination, "0".repeat(64), new AbortController().signal),
    ).rejects.toThrow("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
    const aborted = new AbortController();
    aborted.abort();
    await expect(logicalEntryHash(source, aborted.signal)).rejects.toThrow(
      "GIT_TOOLS_EDITOR_UNAVAILABLE",
    );
  });
  it("hashes a bounded logical entry and refuses oversized content", async () => {
    const { source, hash } = await fixture();
    expect(await logicalEntryHash(source, new AbortController().signal)).toBe(hash);
    await writeFile(source, Buffer.alloc(ENTRY_LIMIT + 1));
    await expect(logicalEntryHash(source, new AbortController().signal)).rejects.toThrow(
      "GIT_TOOLS_EDITOR_RUNTIME_DENIED",
    );
  });
  it.skipIf(process.platform === "win32")("refuses symlink sources before copying", async () => {
    const { source, root, destination, hash } = await fixture();
    const link = path.join(root, "link.bin");
    await symlink(source, link);
    await expect(
      copyPinnedArtifact(link, destination, hash, new AbortController().signal),
    ).rejects.toThrow("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
  });
});
