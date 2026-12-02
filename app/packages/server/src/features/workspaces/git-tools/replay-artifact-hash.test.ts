import { mkdtemp, writeFile, rm, rename } from "node:fs/promises";
import type { FileHandle } from "node:fs/promises";
import { createHash } from "node:crypto";
import path from "node:path";
import os from "node:os";
import { afterEach, expect, test, vi } from "vitest";
const control = vi.hoisted(() => ({
  afterOpen: undefined as ((file: string, handle: FileHandle) => Promise<void>) | undefined,
  virtualArchive: "",
  builtinUnavailable: false,
  physicalPathMismatch: false,
  builtinLoads: 0,
  physicalOpens: 0,
  physicalStats: 0,
  physicalPaths: 0,
}));
vi.mock("node:module", async () => {
  const actual = await vi.importActual<typeof import("node:module")>("node:module");
  const fs = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
  return {
    ...actual,
    createRequire: (filename: Parameters<typeof actual.createRequire>[0]) => {
      const load = actual.createRequire(filename);
      return Object.assign((id: string) => {
        if (id !== "original-fs") return load(id);
        control.builtinLoads++;
        if (control.builtinUnavailable) throw new Error("unavailable built-in");
        return {
          promises: {
            ...fs,
            realpath: async (candidate: string) => {
              control.physicalPaths++;
              return control.physicalPathMismatch
                ? path.dirname(candidate)
                : fs.realpath(candidate);
            },
            lstat: async (...args: Parameters<typeof fs.lstat>) => {
              control.physicalStats++;
              return fs.lstat(...args);
            },
            open: async (...args: Parameters<typeof fs.open>) => {
              control.physicalOpens++;
              const handle = await fs.open(...args);
              if (typeof args[0] === "string") await control.afterOpen?.(args[0], handle);
              return handle;
            },
          },
        };
      }, load);
    },
  };
});
vi.mock("node:fs/promises", async () => {
  const actual = await vi.importActual<typeof import("node:fs/promises")>("node:fs/promises");
  return {
    ...actual,
    lstat: async (...args: Parameters<typeof actual.lstat>) =>
      actual.lstat(
        args[0] === control.virtualArchive ? path.dirname(control.virtualArchive) : args[0],
        args[1],
      ),
    open: async (...args: Parameters<typeof actual.open>) => {
      if (args[0] === control.virtualArchive) throw new Error("unexpected virtual archive open");
      const handle = await actual.open(...args);
      if (typeof args[0] === "string") await control.afterOpen?.(args[0], handle);
      return handle;
    },
  };
});
import { replayArtifactHash } from "./replay-self-node.js";
const roots: string[] = [];
const electronDescriptor = Object.getOwnPropertyDescriptor(process.versions, "electron");
afterEach(async () => {
  control.afterOpen = undefined;
  control.virtualArchive = "";
  control.builtinUnavailable = false;
  control.physicalPathMismatch = false;
  control.builtinLoads = 0;
  control.physicalOpens = 0;
  control.physicalStats = 0;
  control.physicalPaths = 0;
  if (electronDescriptor) Object.defineProperty(process.versions, "electron", electronDescriptor);
  else Reflect.deleteProperty(process.versions, "electron");
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});
async function file(name = "fixed.bin") {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-hash-lifetime-"));
  roots.push(root);
  const target = path.join(root, name);
  await writeFile(target, Buffer.alloc(131072, 7));
  return target;
}
function electron() {
  Object.defineProperty(process.versions, "electron", {
    value: "mocked-fs-owner",
    configurable: true,
  });
}
test("artifact hash refuses aborted or expired delivery even when identical bytes are cached", async () => {
  const target = await file();
  const expected = await replayArtifactHash(target);
  expect(control.builtinLoads).toBe(0);
  const cancellation = new AbortController();
  cancellation.abort();
  await expect(
    replayArtifactHash(target, 1048576, { signal: cancellation.signal }),
  ).rejects.toThrow("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
  await expect(
    replayArtifactHash(target, 1048576, { deadlineAt: performance.now() - 1 }),
  ).rejects.toThrow("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
  expect(await replayArtifactHash(target, 1048576, { deadlineAt: performance.now() + 5000 })).toBe(
    expected,
  );
});

test("Electron fingerprints physical archive bytes despite virtual directory stats and never falls back", async () => {
  const target = await file("app.asar");
  control.virtualArchive = target;
  electron();
  const expected = createHash("sha256").update(Buffer.alloc(131072, 7)).digest("hex");
  expect(await replayArtifactHash(target)).toBe(expected);
  expect(control.physicalPaths).toBe(1);
  expect(control.physicalStats).toBe(2);
  expect(control.physicalOpens).toBe(1);
  expect(await replayArtifactHash(target)).toBe(expected);
  expect(control.physicalStats).toBe(3);
  expect(control.physicalOpens).toBe(1);
  control.builtinUnavailable = true;
  await expect(replayArtifactHash(target)).rejects.toThrow("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
  control.builtinUnavailable = false;
  control.physicalPathMismatch = true;
  await expect(replayArtifactHash(target)).rejects.toThrow("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
  expect(control.physicalOpens).toBe(1);
});

test("physical archive hashing retains byte bounds and refuses changed physical identity", async () => {
  const target = await file();
  electron();
  await expect(replayArtifactHash(target, 4)).rejects.toThrow("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
  expect(control.physicalOpens).toBe(0);
  let closed = false;
  control.afterOpen = async (candidate, handle) => {
    if (candidate !== target) return;
    const close = handle.close.bind(handle);
    vi.spyOn(handle, "close").mockImplementation(async () => {
      await close();
      closed = true;
    });
    await rename(target, `${target}.old`);
    await writeFile(target, Buffer.alloc(131072, 8));
  };
  await expect(replayArtifactHash(target)).rejects.toThrow("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
  expect(closed).toBe(true);
  control.afterOpen = undefined;
  await expect(replayArtifactHash(path.dirname(target))).rejects.toThrow(
    "GIT_TOOLS_EDITOR_RUNTIME_DENIED",
  );
});

test("Electron cancellation drains physical open and close before rejecting without caching a result", async () => {
  const target = await file();
  electron();
  const cancellation = new AbortController();
  let entered!: () => void;
  let release!: () => void;
  let closed = false;
  const opened = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  control.afterOpen = async (_, handle) => {
    const close = handle.close.bind(handle);
    vi.spyOn(handle, "close").mockImplementation(async () => {
      await close();
      closed = true;
    });
    entered();
    await gate;
  };
  let settled = false;
  const hash = replayArtifactHash(target, 1048576, { signal: cancellation.signal });
  void hash.then(
    () => {
      settled = true;
      return undefined;
    },
    () => {
      settled = true;
    },
  );
  await opened;
  cancellation.abort();
  expect(settled).toBe(false);
  expect(closed).toBe(false);
  release();
  await expect(hash).rejects.toThrow("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
  expect(closed).toBe(true);
  control.afterOpen = undefined;
  await replayArtifactHash(target);
  expect(control.physicalOpens).toBe(2);
  await expect(
    replayArtifactHash(target, 1048576, { deadlineAt: performance.now() - 1 }),
  ).rejects.toThrow("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
});
test("cancellation drains an already opened pending handle and its close before rejecting", async () => {
  const target = await file();
  const cancellation = new AbortController();
  let entered!: () => void;
  let release!: () => void;
  let closed = false;
  const opened = new Promise<void>((resolve) => {
    entered = resolve;
  });
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  control.afterOpen = async (candidate, handle) => {
    if (candidate !== target) return;
    const original = handle.close.bind(handle);
    vi.spyOn(handle, "close").mockImplementation(async () => {
      await original();
      closed = true;
    });
    entered();
    await gate;
  };
  let settled = false;
  const hash = replayArtifactHash(target, 1048576, { signal: cancellation.signal });
  void hash.then(
    () => {
      settled = true;
      return undefined;
    },
    () => {
      settled = true;
    },
  );
  await opened;
  cancellation.abort();
  expect(settled).toBe(false);
  expect(closed).toBe(false);
  release();
  await expect(hash).rejects.toThrow("GIT_TOOLS_EDITOR_RUNTIME_DENIED");
  expect(closed).toBe(true);
});
