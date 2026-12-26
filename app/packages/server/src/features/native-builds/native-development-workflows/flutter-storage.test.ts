import { afterEach, expect, test, vi } from "vitest";
import os from "node:os";
import path from "node:path";
import { createFlutterBuildStorage, createFlutterStorageEnvironment } from "./flutter-storage.js";
import type { ResolvedIosArtifactExportStorage } from "../native-artifact-export/index.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});
async function fixture() {
  const root = await createTempDir("amble-flutter-storage-", { cleanup: "manual" });
  roots.push(root);
  const controller = new AbortController();
  const layout: ResolvedIosArtifactExportStorage = {
    workspaceRoot: root,
    taskName: "task",
    outputRoot: path.join(root, "owned", "export"),
    archivePath: path.join(root, "owned", "archive"),
    derivedDataPath: path.join(root, "owned", "derived"),
    sourcePackagesPath: path.join(root, "owned", "packages"),
    resultBundlePath: path.join(root, "owned", "result"),
    tmpRoot: path.join(root, "owned", "tmp"),
    cacheRoot: path.join(root, "owned", "cache"),
    symroot: path.join(root, "owned", "products"),
    objroot: path.join(root, "owned", "objects"),
  };
  const prepare = vi.fn(async () => layout);
  const provider = createFlutterBuildStorage({
    directory: path.join(root, "configured"),
    environment: {},
    prepare,
  });
  const input = {
    root,
    managedRoot: path.join(root, "old-managed"),
    signal: controller.signal,
    authorize: () => !controller.signal.aborted,
  };
  return { root, layout, prepare, provider, input, controller };
}
test("Flutter uses the configured owner for native helpers, temp and caches without caller paths", async () => {
  const f = await fixture();
  const output = await f.provider(f.input);
  expect(output.managedRoot).toBe(f.layout.derivedDataPath);
  expect(output.environment).not.toHaveProperty("PUB_CACHE");
  expect(output.environment.TEMP).toBe(f.layout.tmpRoot);
  expect(f.prepare).toHaveBeenCalledWith(
    expect.objectContaining({
      context: expect.objectContaining({
        workspace: { root: f.root, revision: "native-preview-storage" },
      }),
    }),
  );
});
test("an enrolled launcher must execute the exact admitted source workspace", async () => {
  const f = await fixture();
  f.layout.launcher = {
    executable: "installed-amble-build",
    args: ["run", "task", "--"],
    workspaceRoot: f.root,
  };
  expect((await f.provider(f.input)).launcher).toEqual(f.layout.launcher);
  expect((await f.provider(f.input)).environment.PUB_CACHE).toBe(
    path.join(f.layout.cacheRoot, "pub"),
  );
  f.layout.launcher.workspaceRoot = os.tmpdir();
  await expect(f.provider(f.input)).rejects.toThrow("NATIVE_PREVIEW_UNAVAILABLE");
});
test("revocation before and during storage preparation prevents launch recipe delivery", async () => {
  const f = await fixture();
  f.controller.abort();
  await expect(f.provider(f.input)).rejects.toThrow("NATIVE_TARGET_DENIED");
  expect(f.prepare).not.toHaveBeenCalled();
  const second = await fixture();
  second.prepare.mockImplementation(async () => {
    second.controller.abort();
    return second.layout;
  });
  await expect(second.provider(second.input)).rejects.toThrow("NATIVE_TARGET_DENIED");
});

test("passive Flutter inspection receives the configured stable cache without creating staging", async () => {
  const f = await fixture();
  const prepare = vi.fn();
  const createStorage = vi.fn(async () => ({
    inspect: vi.fn(async () => ({
      id: "storage" as const,
      status: "ready" as const,
      code: null,
      recoveryId: null,
    })),
    prepare,
    inspectionOptions: vi.fn(async () => ({
      args: [],
      env: { PUB_CACHE: path.join(f.root, "stable-pub") },
    })),
  }));
  const inspect = createFlutterStorageEnvironment({
    directory: f.root,
    environment: {},
    createStorage,
  });
  const context = {
    workspace: { root: f.root, revision: "source" },
    signal: f.controller.signal,
    current: () => true,
    authorize: async () => true,
  };
  expect(await inspect(context)).toEqual({ PUB_CACHE: path.join(f.root, "stable-pub") });
  expect(await inspect(context)).toEqual({ PUB_CACHE: path.join(f.root, "stable-pub") });
  expect(prepare).not.toHaveBeenCalled();
});
test("unverified storage cannot fall through to default cache paths during passive readiness", async () => {
  const f = await fixture();
  const inspectionOptions = vi.fn();
  const inspect = createFlutterStorageEnvironment({
    directory: f.root,
    environment: {},
    createStorage: async () => ({
      inspect: async () => ({
        id: "storage",
        status: "unknown",
        code: "NATIVE_EXPORT_STORAGE_UNAVAILABLE",
        recoveryId: "check-build-storage",
      }),
      prepare: vi.fn(),
      inspectionOptions,
    }),
  });
  await expect(
    inspect({
      workspace: { root: f.root, revision: "source" },
      signal: f.controller.signal,
      current: () => true,
      authorize: async () => true,
    }),
  ).rejects.toThrow("NATIVE_PREVIEW_UNAVAILABLE");
  expect(inspectionOptions).not.toHaveBeenCalled();
});
