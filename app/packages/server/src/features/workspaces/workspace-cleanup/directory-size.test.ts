import { mkdir, mkdtemp, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import type { Dirent } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, parse, resolve, sep } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { measureDirectorySize } from "./directory-size.js";

// Keep real Node filesystem fixtures. Hooks place actual replacements at async boundaries;
// read/open counters verify the entry budget rather than only the resulting byte count.
const io = vi.hoisted(() => ({
  beforeOpen: null as ((path: string) => Promise<void>) | null,
  afterOpen: null as ((path: string) => Promise<void>) | null,
  beforeRead: null as ((path: string) => Promise<void>) | null,
  beforeClose: null as ((path: string) => Promise<void>) | null,
  opened: [] as string[],
  reads: [] as string[],
  closed: [] as string[],
  buffers: [] as number[],
}));
vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    async opendir(...args: Parameters<typeof actual.opendir>) {
      const path = String(args[0]);
      await io.beforeOpen?.(path);
      const directory = await actual.opendir(...args);
      io.opened.push(path);
      io.buffers.push(typeof args[1] === "object" ? (args[1]?.bufferSize ?? -1) : -1);
      const read = directory.read.bind(directory) as () => Promise<Dirent | null>;
      const close = directory.close.bind(directory) as () => Promise<void>;
      directory.read = (async () => {
        io.reads.push(path);
        await io.beforeRead?.(path);
        return read();
      }) as typeof directory.read;
      directory.close = (async () => {
        try {
          await io.beforeClose?.(path);
        } finally {
          await close();
          io.closed.push(path);
        }
      }) as typeof directory.close;
      try {
        await io.afterOpen?.(path);
      } catch (error) {
        await directory.close();
        throw error;
      }
      return directory;
    },
  };
});
beforeEach(() => {
  io.beforeOpen = null;
  io.afterOpen = null;
  io.beforeRead = null;
  io.beforeClose = null;
  io.opened.length = 0;
  io.reads.length = 0;
  io.closed.length = 0;
  io.buffers.length = 0;
});

async function withTempDir<T>(run: (dir: string) => Promise<T>): Promise<T> {
  const dir = await mkdtemp(join(tmpdir(), "amble-cleanup-size-"));
  const resolved = resolve(dir);
  const temp = resolve(tmpdir());
  if (!resolved.startsWith(temp + sep) || !basename(resolved).startsWith("amble-cleanup-size-")) {
    throw new Error("Refusing to clean a fixture outside the owned temp root");
  }
  try {
    return await run(dir);
  } finally {
    await rm(resolved, { recursive: true, force: true });
  }
}

test("measures nested files and reports apparent bytes", async () => {
  await withTempDir(async (dir) => {
    await writeFile(join(dir, "a.txt"), Buffer.alloc(10, 1));
    await mkdir(join(dir, "nested"));
    await writeFile(join(dir, "nested", "b.bin"), Buffer.alloc(2048, 2));
    await mkdir(join(dir, "empty"));
    const result = await measureDirectorySize(dir);
    expect(result.status).toBe("measured");
    expect(result.bytes).toBe(2058);
    expect(result.bounded).toBe(false);
  });
});

test("stops at the entry bound and marks the measurement as at-least", async () => {
  await withTempDir(async (dir) => {
    for (let index = 0; index < 12; index += 1) {
      await writeFile(join(dir, `file-${index}.txt`), Buffer.alloc(10, index));
    }
    const result = await measureDirectorySize(dir, { maxEntries: 5 });
    expect(result.status).toBe("at-least");
    expect(result.bounded).toBe(true);
    expect(result.bytes).toBeLessThan(120);
  });
});

test("refuses a filesystem root and reports a missing workspace honestly", async () => {
  const root = parse(resolve(tmpdir())).root;
  const rootResult = await measureDirectorySize(root);
  expect(rootResult.status).toBe("unavailable");
  expect(rootResult.reason).toBe("unsafe-root");

  await withTempDir(async (dir) => {
    const missing = await measureDirectorySize(join(dir, "absent"));
    expect(missing.status).toBe("unavailable");
    expect(missing.reason).toBe("missing");
    expect(missing.bytes).toBeNull();
  });
});

test("does not follow a symbolic link out of the workspace", async () => {
  await withTempDir(async (dir) => {
    const outside = join(dir, "outside");
    const workspace = join(dir, "workspace");
    await mkdir(outside);
    await mkdir(workspace);
    await writeFile(join(outside, "large.bin"), Buffer.alloc(4096, 4));
    await writeFile(join(workspace, "inside.txt"), Buffer.alloc(7, 5));
    await symlink(outside, join(workspace, "escape"), "junction");
    const result = await measureDirectorySize(workspace);
    expect(result.status).toBe("measured");
    expect(result.bytes).toBe(7);
    expect(result.skippedSymlinks).toBe(1);
  });
});

test("enumerates only the entry budget in a directory much larger than the limit", async () => {
  await withTempDir(async (dir) => {
    for (let index = 0; index < 1024; index++)
      await writeFile(join(dir, `entry-${index}.bin`), Buffer.alloc(10));
    const result = await measureDirectorySize(dir, { maxEntries: 7 });
    expect(result).toMatchObject({
      status: "at-least",
      bounded: true,
      reason: "bounded",
      bytes: 70,
    });
    expect(io.reads).toHaveLength(7);
    expect(io.opened).toHaveLength(1);
    expect(io.buffers).toEqual([1]);
    expect(io.closed).toEqual(io.opened);
  });
});

test.each(["cancel", "timeout"] as const)(
  "stops during streamed enumeration on %s and closes the handle",
  async (stop) => {
    await withTempDir(async (dir) => {
      for (let index = 0; index < 20; index++)
        await writeFile(join(dir, `entry-${index}.bin`), Buffer.alloc(10));
      let at = 0;
      const controller = new AbortController();
      io.beforeRead = async () => {
        if (io.reads.length !== 3) return;
        if (stop === "cancel") controller.abort();
        else at = 50;
      };
      const result = await measureDirectorySize(dir, {
        signal: controller.signal,
        timeoutMs: 40,
        now: () => at,
      });
      expect(result).toMatchObject({
        status: stop === "cancel" ? "unavailable" : "at-least",
        bounded: true,
        reason: "timeout",
        bytes: 20,
      });
      expect(io.reads).toHaveLength(3);
      expect(io.closed).toEqual(io.opened);
    });
  },
);

test("does not enumerate for an already cancelled request or zero entry budget", async () => {
  await withTempDir(async (dir) => {
    const controller = new AbortController();
    controller.abort();
    expect(await measureDirectorySize(dir, { signal: controller.signal })).toMatchObject({
      status: "unavailable",
      reason: "timeout",
      bytes: 0,
    });
    expect(await measureDirectorySize(dir, { maxEntries: 0 })).toMatchObject({
      status: "at-least",
      reason: "bounded",
      bytes: 0,
    });
    expect(io.opened).toEqual([]);
  });
});

test.each(["symlink", "directory"] as const)(
  "refuses a queued directory replaced by a %s before descent",
  async (replacement) => {
    await withTempDir(async (dir) => {
      const workspace = join(dir, "workspace"),
        outside = join(dir, "outside");
      await mkdir(workspace);
      await mkdir(outside);
      const approved = await realpath(workspace),
        queued = join(approved, "queued");
      await mkdir(queued);
      await writeFile(join(approved, "inside.bin"), Buffer.alloc(7));
      await writeFile(join(queued, "old.bin"), Buffer.alloc(19));
      await writeFile(join(outside, "private.bin"), Buffer.alloc(4096));
      let swapped = false;
      io.beforeClose = async (path) => {
        if (path !== approved || swapped) return;
        swapped = true;
        await rename(queued, join(dir, "original-queued"));
        if (replacement === "symlink") await symlink(outside, queued, "junction");
        else {
          await mkdir(queued);
          await writeFile(join(queued, "replacement.bin"), Buffer.alloc(8192));
        }
      };
      const result = await measureDirectorySize(approved);
      expect(swapped).toBe(true);
      expect(result).toMatchObject({
        status: "at-least",
        bounded: true,
        reason: "unreadable",
        bytes: 7,
      });
      expect(result.skippedSymlinks).toBe(replacement === "symlink" ? 1 : 0);
      expect(io.opened).toEqual([approved]); // No descent into either replacement.
      expect(io.closed).toEqual(io.opened);
    });
  },
);

test.each(["before-open", "after-open"] as const)(
  "detects an outside symlink swap %s before reading its directory entries",
  async (when) => {
    await withTempDir(async (dir) => {
      const workspace = join(dir, "workspace"),
        outside = join(dir, "outside");
      await mkdir(workspace);
      await mkdir(outside);
      const approved = await realpath(workspace),
        queued = join(approved, "queued");
      await mkdir(queued);
      await writeFile(join(approved, "inside.bin"), Buffer.alloc(7));
      await writeFile(join(outside, "private.bin"), Buffer.alloc(4096));
      let swapped = false;
      const swap = async (path: string) => {
        if (path !== queued || swapped) return;
        swapped = true;
        await rename(queued, join(dir, "original-queued"));
        await symlink(outside, queued, "junction");
      };
      if (when === "before-open") io.beforeOpen = swap;
      else io.afterOpen = swap;
      const result = await measureDirectorySize(approved);
      expect(swapped).toBe(true);
      expect(result).toMatchObject({
        status: "at-least",
        bytes: 7,
        reason: "unreadable",
        skippedSymlinks: 1,
      });
      expect(io.reads).not.toContain(queued);
      expect(io.closed).toEqual(io.opened);
    });
  },
);

test("rejects replacement of the approved root during open without reading outside entries", async () => {
  await withTempDir(async (dir) => {
    const workspace = join(dir, "workspace"),
      outside = join(dir, "outside");
    await mkdir(workspace);
    await mkdir(outside);
    await writeFile(join(outside, "private.bin"), Buffer.alloc(4096));
    const approved = await realpath(workspace);
    io.beforeOpen = async (path) => {
      if (path !== approved) return;
      await rename(approved, join(dir, "original-root"));
      await symlink(outside, approved, "junction");
    };
    expect(await measureDirectorySize(approved)).toMatchObject({
      status: "unavailable",
      bytes: null,
      reason: "unsafe-root",
    });
    expect(io.reads).toEqual([]);
    expect(io.closed).toEqual(io.opened);
  });
});

test("keeps the depth limit while retaining bytes from the inspected prefix", async () => {
  await withTempDir(async (dir) => {
    await writeFile(join(dir, "inside.bin"), Buffer.alloc(7));
    await mkdir(join(dir, "nested"));
    await writeFile(join(dir, "nested", "deep.bin"), Buffer.alloc(4096));
    expect(await measureDirectorySize(dir, { maxDepth: 0 })).toMatchObject({
      status: "at-least",
      bytes: 7,
      bounded: true,
      reason: "bounded",
    });
    expect(io.opened).toHaveLength(1);
    expect(io.closed).toEqual(io.opened);
  });
});
