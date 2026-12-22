import { createHash } from "node:crypto";
import { promises as fs } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, test, vi } from "vitest";
import { assertDeveloperSourceAccess } from "../service.js";
import { isDeveloperSourcePath } from "../developer-source-policy.js";
import { createDirectorySnapshot, type DirectorySnapshotInput } from "./index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  for (const root of roots.splice(0)) await removeTempDir(root);
});

async function fixture() {
  const root = await fs.realpath(await createTempDir("amble-snapshot-", { cleanup: "manual" }));
  roots.push(root);
  const source = path.join(root, "source");
  const destination = path.join(root, "destinations");
  await fs.mkdir(source);
  await fs.mkdir(destination);
  const controller = new AbortController();
  const grants = { source: true, destination: true };
  const input: DirectorySnapshotInput = {
    sourceRoot: source,
    destinationParent: destination,
    destinationName: "worker-1",
    signal: controller.signal,
    authority: {
      recheckSource: vi.fn(async () => {
        if (!grants.source) throw new Error("source withdrawn");
      }),
      recheckDestination: vi.fn(async () => {
        if (!grants.destination) throw new Error("destination withdrawn");
      }),
      assertCurrent: vi.fn(() => {
        if (!grants.source || !grants.destination) throw new Error("grant withdrawn");
      }),
    },
    // Explicit full-Owner fixture policy; no product fallback supplies these permissions.
    readPolicy: {
      maxBytes: 1024 * 1024,
      authorizeEntry: vi.fn(async () => true),
      authorizeRead: vi.fn(async () => true),
      authorizeListing: vi.fn(async () => true),
    },
    authorizeContent: vi.fn(async () => true),
    onCreated: vi.fn(async () => {}),
    limits: {
      maxEntries: 100,
      maxFileBytes: 1024 * 1024,
      maxTotalBytes: 2 * 1024 * 1024,
      maxDepth: 8,
      deadlineMs: 5000,
    },
  };
  return { root, source, destination, input, controller, grants };
}

describe("directory snapshot gateway", () => {
  test("captures binary bytes and empty directories into three independent destinations", async () => {
    const f = await fixture();
    const bytes = Buffer.from([0, 255, 128, 1, 0, 42]);
    await fs.writeFile(path.join(f.source, "asset.bin"), bytes);
    await fs.writeFile(path.join(f.source, "empty.txt"), "");
    await fs.mkdir(path.join(f.source, "empty"));
    const results = await Promise.all(
      [1, 2, 3].map((index) =>
        createDirectorySnapshot({ ...f.input, destinationName: `worker-${index}` }),
      ),
    );
    expect(results.map((result) => result.status)).toEqual(["completed", "completed", "completed"]);
    for (const result of results) {
      expect(await fs.readFile(path.join(result.destinationRoot, "asset.bin"))).toEqual(bytes);
      expect(await fs.readdir(path.join(result.destinationRoot, "empty"))).toEqual([]);
      expect(await fs.readFile(path.join(result.destinationRoot, "empty.txt"))).toHaveLength(0);
      expect(result.entries.find((entry) => entry.relativePath === "asset.bin")).toMatchObject({
        complete: true,
        bytes: bytes.length,
        sha256: createHash("sha256").update(bytes).digest("hex"),
      });
      expect(result.destinationIdentity).toBeTruthy();
    }
    await fs.writeFile(path.join(results[0].destinationRoot, "asset.bin"), "worker-one-change");
    expect(await fs.readFile(path.join(results[1].destinationRoot, "asset.bin"))).toEqual(bytes);
    expect(await fs.readFile(path.join(results[2].destinationRoot, "asset.bin"))).toEqual(bytes);
    expect(await fs.readFile(path.join(f.source, "asset.bin"))).toEqual(bytes);
    expect(f.input.onCreated).toHaveBeenCalledTimes(3);
  });

  test("refuses an existing root and concurrent same-root creation without overwriting", async () => {
    const f = await fixture();
    await fs.writeFile(path.join(f.source, "source.txt"), "source");
    const results = await Promise.all([
      createDirectorySnapshot(f.input),
      createDirectorySnapshot(f.input),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual(["completed", "conflict"]);
    expect(f.input.onCreated).toHaveBeenCalledTimes(1);
    const target = results.find((result) => result.created)!.destinationRoot;
    await fs.writeFile(path.join(target, "source.txt"), "user work");
    expect((await createDirectorySnapshot(f.input)).status).toBe("conflict");
    expect(await fs.readFile(path.join(target, "source.txt"), "utf8")).toBe("user work");
    expect(f.input.onCreated).toHaveBeenCalledTimes(1);
  });

  test.each(["source", "destination"] as const)(
    "final %s withdrawal after awaited admission prevents root creation",
    async (grant) => {
      const f = await fixture();
      f.input.authority.recheckDestination = async () => {
        await Promise.resolve();
        f.grants[grant] = false;
      };
      const result = await createDirectorySnapshot(f.input);
      expect(result).toMatchObject({ status: "denied", created: false });
      expect(await fs.readdir(f.destination)).toEqual([]);
      expect(f.input.onCreated).not.toHaveBeenCalled();
    },
  );

  test("root identity is captured before awaited admission rather than adopting a replacement", async () => {
    const f = await fixture();
    await fs.writeFile(path.join(f.source, "keep.txt"), "original");
    f.input.authority.recheckSource = async () => {
      await fs.rename(f.source, path.join(f.root, "original-source"));
      await fs.mkdir(f.source);
    };
    expect(await createDirectorySnapshot(f.input)).toMatchObject({
      status: "conflict",
      created: false,
    });
    expect(await fs.readdir(f.destination)).toEqual([]);
    expect(await fs.readFile(path.join(f.root, "original-source", "keep.txt"), "utf8")).toBe(
      "original",
    );
  });

  test.each(["cancel", "journal failure"])(
    "retains the exclusive root after %s at the awaited receipt",
    async (reason) => {
      const f = await fixture();
      await fs.writeFile(path.join(f.source, "keep.txt"), "original");
      f.input.onCreated = vi.fn(async (outcome) => {
        expect(Object.isFrozen(outcome)).toBe(true);
        expect(outcome.destinationIdentity).toBeTruthy();
        if (reason === "cancel") f.controller.abort();
        else throw new Error("controlled durable receipt failure");
      });
      const result = await createDirectorySnapshot(f.input);
      expect(result).toMatchObject({
        status: "partial",
        created: true,
        failure: reason === "cancel" ? "cancelled" : "failed",
      });
      expect(await fs.readdir(result.destinationRoot)).toEqual([]);
      expect(await fs.readFile(path.join(f.source, "keep.txt"), "utf8")).toBe("original");
      expect(f.input.onCreated).toHaveBeenCalledTimes(1);
    },
  );

  test("source read revocation after per-entry policy prevents copying that file", async () => {
    const f = await fixture();
    await fs.writeFile(path.join(f.source, "source.txt"), "original");
    f.input.readPolicy.authorizeRead = async () => {
      f.grants.source = false;
      return true;
    };
    const result = await createDirectorySnapshot(f.input);
    expect(result).toMatchObject({ status: "partial", failure: "denied" });
    expect(await fs.readdir(result.destinationRoot)).toEqual([]);
  });

  test("destination withdrawal immediately before file creation retains only the root", async () => {
    const f = await fixture();
    await fs.writeFile(path.join(f.source, "source.txt"), "original");
    f.input.authority.recheckDestination = async (_binding, step) => {
      if (step.operation === "write-file") f.grants.destination = false;
    };
    const result = await createDirectorySnapshot(f.input);
    expect(result).toMatchObject({ status: "partial", failure: "denied" });
    expect(await fs.readdir(result.destinationRoot)).toEqual([]);
  });

  test("destination replacement across admission cannot redirect a file write", async () => {
    const f = await fixture();
    await fs.writeFile(path.join(f.source, "source.txt"), "original");
    const retired = path.join(f.destination, "retained-original");
    f.input.authority.recheckDestination = async (binding, step) => {
      if (step.operation === "write-file") {
        await fs.rename(binding.destinationRoot, retired);
        await fs.mkdir(binding.destinationRoot);
      }
    };
    const result = await createDirectorySnapshot(f.input);
    expect(result).toMatchObject({ status: "partial", failure: "conflict" });
    expect(result.destinationIdentity).toBeTruthy();
    expect(await fs.readdir(retired)).toEqual([]);
    expect(await fs.readdir(result.destinationRoot)).toEqual([]);
  });

  test("revocation between bounded writes retains an incomplete file and closes its handle", async () => {
    const f = await fixture();
    const bytes = Buffer.alloc(128 * 1024, 42);
    await fs.writeFile(path.join(f.source, "source.bin"), bytes);
    let writes = 0;
    f.input.authority.recheckDestination = async (_binding, step) => {
      // First is exclusive open admission, second is the first chunk, third withdraws.
      if (step.operation === "write-file" && ++writes === 3) f.grants.destination = false;
    };
    const result = await createDirectorySnapshot(f.input);
    expect(result).toMatchObject({ status: "partial", failure: "denied" });
    expect(result.entries).toEqual([
      expect.objectContaining({ relativePath: "source.bin", bytes: 64 * 1024, complete: false }),
    ]);
    const savedFile = path.join(result.destinationRoot, "source.bin");
    expect(await fs.readFile(savedFile)).toEqual(bytes.subarray(0, 64 * 1024));
    await fs.rename(savedFile, path.join(result.destinationRoot, "retained.bin"));
    expect(await fs.readFile(path.join(f.source, "source.bin"))).toEqual(bytes);
  });

  test("an actual same-inode inter-chunk edit conflicts and preserves the changed first chunk", async () => {
    const f = await fixture();
    const bytes = Buffer.alloc(128 * 1024, 42);
    const changed = Buffer.alloc(64 * 1024, 81);
    await fs.writeFile(path.join(f.source, "source.bin"), bytes);
    let writes = 0;
    let edited = false;
    f.input.authority.recheckDestination = async (binding, step) => {
      if (step.operation !== "write-file" || ++writes !== 3) return;
      const target = path.join(binding.destinationRoot, step.relativePath);
      const before = await fs.stat(target, { bigint: true });
      expect(before.size).toBe(64n * 1024n);
      expect(await fs.readFile(target)).toEqual(bytes.subarray(0, 64 * 1024));
      const editor = await fs.open(target, "r+");
      try {
        expect((await editor.write(changed, 0, changed.length, 0)).bytesWritten).toBe(
          changed.length,
        );
        await editor.sync();
      } finally {
        await editor.close();
      }
      const after = await fs.stat(target, { bigint: true });
      expect([after.dev, after.ino, after.size]).toEqual([before.dev, before.ino, before.size]);
      edited = true;
    };
    const result = await createDirectorySnapshot(f.input);
    expect(edited).toBe(true);
    expect(result).toMatchObject({ status: "partial", failure: "conflict", created: true });
    expect(result.destinationIdentity).toBeTruthy();
    expect(result.entries).toEqual([
      expect.objectContaining({ relativePath: "source.bin", complete: false }),
    ]);
    expect(result.entries[0].sha256).toBeUndefined();
    const savedFile = path.join(result.destinationRoot, "source.bin");
    const retained = await fs.readFile(savedFile);
    expect([64 * 1024, bytes.length]).toContain(retained.length);
    expect(result.entries[0].bytes).toBe(retained.length);
    expect(retained.subarray(0, changed.length)).toEqual(changed);
    expect(retained.subarray(changed.length)).toEqual(
      bytes.subarray(changed.length, retained.length),
    );
    await fs.rename(savedFile, path.join(result.destinationRoot, "retained.bin"));
    expect(await fs.readFile(path.join(f.source, "source.bin"))).toEqual(bytes);
  });

  test("verification reads destination bytes instead of attributing the source digest to an edited file", async () => {
    const f = await fixture();
    const bytes = Buffer.alloc(128 * 1024, 42);
    const changed = Buffer.alloc(bytes.length, 81);
    await fs.writeFile(path.join(f.source, "source.bin"), bytes);
    let edited = false;
    f.input.authority.recheckDestination = async (binding, step) => {
      if (step.operation !== "write-file" || edited) return;
      const target = path.join(binding.destinationRoot, step.relativePath);
      const before = await fs
        .stat(target, { bigint: true })
        .catch((error: NodeJS.ErrnoException) => {
          if (error.code !== "ENOENT") throw error;
          return null;
        });
      // Only the verification admission occurs after both chunks have been written.
      if (!before || before.size !== BigInt(bytes.length)) return;
      const editor = await fs.open(target, "r+");
      try {
        expect((await editor.write(changed, 0, changed.length, 0)).bytesWritten).toBe(
          changed.length,
        );
        await editor.sync();
      } finally {
        await editor.close();
      }
      const after = await fs.stat(target, { bigint: true });
      expect([after.dev, after.ino, after.size]).toEqual([before.dev, before.ino, before.size]);
      edited = true;
    };
    const result = await createDirectorySnapshot(f.input);
    expect(edited).toBe(true);
    expect(result).toMatchObject({ status: "partial", failure: "conflict", created: true });
    expect(result.entries).toEqual([
      expect.objectContaining({ relativePath: "source.bin", bytes: bytes.length, complete: false }),
    ]);
    expect(result.entries[0].sha256).toBeUndefined();
    expect(await fs.readFile(path.join(result.destinationRoot, "source.bin"))).toEqual(changed);
    expect(await fs.readFile(path.join(f.source, "source.bin"))).toEqual(bytes);
  });

  test.each(["source root", "source child", "destination parent"])(
    "denies a linked %s",
    async (location) => {
      const f = await fixture();
      const external = path.join(f.root, "external");
      await fs.mkdir(external);
      await fs.writeFile(path.join(external, "private.txt"), "not copied");
      const linked =
        location === "source child" ? path.join(f.source, "link") : path.join(f.root, "link");
      await fs.symlink(external, linked, process.platform === "win32" ? "junction" : "dir");
      if (location === "source root") f.input.sourceRoot = linked;
      if (location === "destination parent") f.input.destinationParent = linked;
      const result = await createDirectorySnapshot(f.input);
      expect(result.status).toBe(location === "source child" ? "partial" : "denied");
      expect(result.entries).toEqual([]);
      expect(await fs.readdir(external)).toEqual(["private.txt"]);
    },
  );

  test("denies a hardlinked source file without copying its bytes", async () => {
    const f = await fixture();
    const external = path.join(f.root, "external.txt");
    await fs.writeFile(external, "keep outside");
    await fs.link(external, path.join(f.source, "alias.txt"));
    const result = await createDirectorySnapshot(f.input);
    expect(result).toMatchObject({ status: "partial", failure: "denied" });
    expect(await fs.readdir(result.destinationRoot)).toEqual([]);
    expect(await fs.readFile(external, "utf8")).toBe("keep outside");
  });

  test.each([".env", "secret.json", "asset.bin"])(
    "actual Developer path policy does not grant %s through directory placement",
    async (name) => {
      const f = await fixture();
      await fs.writeFile(path.join(f.source, name), "protected bytes");
      f.input.readPolicy.authorizeEntry = async (input) =>
        isDeveloperSourcePath(input.relativePath, input.directory);
      f.input.readPolicy.authorizeRead = async (input) => {
        await assertDeveloperSourceAccess(input);
        return true;
      };
      const result = await createDirectorySnapshot(f.input);
      expect(result).toMatchObject({ status: "partial", failure: "denied" });
      expect(result.entries).toEqual([]);
      expect(await fs.readdir(result.destinationRoot)).toEqual([]);
      expect(f.input.authorizeContent).not.toHaveBeenCalled();
    },
  );

  test("text-path admission alone does not grant arbitrary binary contents", async () => {
    const f = await fixture();
    await fs.writeFile(path.join(f.source, "source.ts"), Buffer.from([0, 255, 128]));
    f.input.authorizeContent = vi.fn(async (entry) => entry.kind === "text");
    const result = await createDirectorySnapshot(f.input);
    expect(result).toMatchObject({ status: "partial", failure: "denied" });
    expect(f.input.authorizeContent).toHaveBeenCalledWith(
      expect.objectContaining({ relativePath: "source.ts", kind: "binary" }),
    );
    expect(await fs.readdir(result.destinationRoot)).toEqual([]);
  });

  test("source edits during content admission conflict without writing stale bytes", async () => {
    const f = await fixture();
    const file = path.join(f.source, "source.txt");
    await fs.writeFile(file, "original");
    f.input.authorizeContent = async () => {
      await fs.writeFile(file, "new user content");
      return true;
    };
    const result = await createDirectorySnapshot(f.input);
    expect(result).toMatchObject({ status: "partial", failure: "conflict" });
    expect(await fs.readdir(result.destinationRoot)).toEqual([]);
    expect(await fs.readFile(file, "utf8")).toBe("new user content");
  });

  test("an independently created destination file is never overwritten or deleted", async () => {
    const f = await fixture();
    await fs.writeFile(path.join(f.source, "source.txt"), "source");
    f.input.authority.recheckDestination = async (binding, step) => {
      if (step.operation === "write-file")
        await fs.writeFile(path.join(binding.destinationRoot, step.relativePath), "user file", {
          flag: "wx",
        });
    };
    const result = await createDirectorySnapshot(f.input);
    expect(result).toMatchObject({ status: "partial", failure: "conflict" });
    expect(await fs.readFile(path.join(result.destinationRoot, "source.txt"), "utf8")).toBe(
      "user file",
    );
    expect(result.entries).toEqual([]);
  });

  test.each(["source", "destination"])(
    "a late %s edit prevents completed snapshot status",
    async (side) => {
      const f = await fixture();
      await fs.writeFile(path.join(f.source, "source.txt"), "source");
      f.input.authority.recheckDestination = async (binding, step) => {
        if (step.operation === "complete")
          await fs.writeFile(
            path.join(side === "source" ? f.source : binding.destinationRoot, "source.txt"),
            "late user change",
          );
      };
      const result = await createDirectorySnapshot(f.input);
      expect(result).toMatchObject({ status: "partial", failure: "conflict" });
      expect(
        await fs.readFile(
          path.join(side === "source" ? f.source : result.destinationRoot, "source.txt"),
          "utf8",
        ),
      ).toBe("late user change");
    },
  );

  test.each([
    ["root", "file"],
    ["root", "link"],
    ["root", "directory"],
    ["nested", "file"],
    ["nested", "link"],
    ["nested", "directory"],
  ] as const)(
    "a foreign %s %s cannot become unmanifested completed content",
    async (location, kind) => {
      const f = await fixture();
      await fs.mkdir(path.join(f.source, "empty"));
      await fs.writeFile(path.join(f.source, "source.txt"), "source");
      const outside = path.join(f.root, "external");
      await fs.mkdir(outside);
      await fs.writeFile(path.join(outside, "keep.txt"), "outside user content");
      let added: string | undefined;
      f.input.authority.recheckDestination = async (binding, step) => {
        if (step.operation !== "complete") return;
        added = path.join(binding.destinationRoot, location === "root" ? "." : "empty", "foreign");
        if (kind === "file") await fs.writeFile(added, "foreign user content", { flag: "wx" });
        else if (kind === "directory") await fs.mkdir(added);
        else await fs.symlink(outside, added, process.platform === "win32" ? "junction" : "dir");
      };
      const result = await createDirectorySnapshot(f.input);
      expect(added).toBeDefined();
      expect(result).toMatchObject({ status: "partial", failure: "conflict", created: true });
      expect(result.destinationIdentity).toBeTruthy();
      expect(result.entries.some((entry) => entry.relativePath.includes("foreign"))).toBe(false);
      const foreign = added!;
      if (kind === "file") expect(await fs.readFile(foreign, "utf8")).toBe("foreign user content");
      else if (kind === "directory") expect(await fs.readdir(foreign)).toEqual([]);
      else {
        expect((await fs.lstat(foreign)).isSymbolicLink()).toBe(true);
        expect(await fs.realpath(foreign)).toBe(outside);
      }
      expect(await fs.readFile(path.join(outside, "keep.txt"), "utf8")).toBe(
        "outside user content",
      );
      expect(await fs.readFile(path.join(result.destinationRoot, "source.txt"), "utf8")).toBe(
        "source",
      );
      expect(await fs.readFile(path.join(f.source, "source.txt"), "utf8")).toBe("source");
      expect(await fs.readdir(path.join(f.source, "empty"))).toEqual([]);
    },
  );

  test.each(["bytes", "entries", "depth"])(
    "retains partial work at the explicit %s quota",
    async (quota) => {
      const f = await fixture();
      await fs.mkdir(path.join(f.source, "one"));
      await fs.mkdir(path.join(f.source, "one", "two"));
      await fs.writeFile(path.join(f.source, "one", "two", "file.txt"), "source bytes");
      if (quota === "bytes") f.input.limits.maxTotalBytes = 1;
      if (quota === "entries") f.input.limits.maxEntries = 1;
      if (quota === "depth") f.input.limits.maxDepth = 1;
      const result = await createDirectorySnapshot(f.input);
      expect(result).toMatchObject({ status: "partial", failure: "limit", created: true });
      expect(await fs.readFile(path.join(f.source, "one", "two", "file.txt"), "utf8")).toBe(
        "source bytes",
      );
      expect((await fs.stat(result.destinationRoot)).isDirectory()).toBe(true);
    },
  );

  test.each(["../escape", "nested/child", "NUL", "."])(
    "rejects invalid destination name %s before effects",
    async (destinationName) => {
      const f = await fixture();
      expect(await createDirectorySnapshot({ ...f.input, destinationName })).toMatchObject({
        status: "denied",
        created: false,
      });
      expect(await fs.readdir(f.destination)).toEqual([]);
    },
  );
});
