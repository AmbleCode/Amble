import { expect, test, vi } from "vitest";
import { chmod, mkdir, symlink, writeFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fixture } from "./test-fixture.js";
import {
  createConfiguredNativeArtifactExportStorage,
  createNativeArtifactExportStorage,
  inspectConfiguredNativeBuildStorage,
} from "./storage.js";
test("allows ordinary source permissions and creates private owned output directories", async () => {
  const f = await fixture();
  try {
    await chmod(f.root, 0o755);
    const storage = createNativeArtifactExportStorage({
      directory: path.join(f.directory, "new-output"),
    });
    expect(await storage.inspect(f.context)).toMatchObject({ status: "ready" });
    const layout = await storage.prepare(f.context, "export");
    expect(layout.workspaceRoot).toBe(f.root);
    expect(layout.outputRoot).toContain("new-output");
  } finally {
    await f.close();
  }
});
test("configured volume policy owns its root permissions and refuses unavailable storage before creation", async () => {
  const f = await fixture();
  try {
    const external = path.join(f.directory, "external");
    await mkdir(external, { mode: 0o755 });
    const validate = vi.fn(async () => {});
    const storage = createNativeArtifactExportStorage({
      directory: external,
      policy: { validate },
    });
    expect(await storage.inspect(f.context)).toMatchObject({ status: "ready" });
    validate.mockRejectedValue(new Error("enrolled volume unavailable"));
    expect(await storage.inspect(f.context)).toMatchObject({
      status: "unknown",
      code: "NATIVE_EXPORT_STORAGE_UNAVAILABLE",
    });
    await expect(storage.prepare(f.context, "export")).rejects.toThrow();
  } finally {
    await f.close();
  }
});
test("rejects linked output roots without following them", async () => {
  const f = await fixture();
  try {
    const link = path.join(f.directory, "linked");
    await symlink(f.root, link, process.platform === "win32" ? "junction" : "dir");
    const storage = createNativeArtifactExportStorage({ directory: link });
    expect(await storage.inspect(f.context)).toMatchObject({ status: "unknown" });
    await expect(storage.prepare(f.context, "export")).rejects.toThrow();
  } finally {
    await f.close();
  }
});
test("passive configured readiness uses enrolled launcher policy without creating build files", async () => {
  const f = await fixture();
  try {
    const home = path.join(f.directory, "home"),
      external = path.join(f.directory, "external");
    await mkdir(path.join(home, ".config"), { recursive: true });
    await mkdir(path.join(external, "workspaces", "task"), { recursive: true, mode: 0o755 });
    await writeFile(
      path.join(home, ".config", "amble-build-volume.json"),
      JSON.stringify({
        schema: 1,
        status: "ACTIVE",
        root: external,
        volumeUuid: "configured-volume",
      }),
    );
    const context = {
      ...f.context,
      workspace: { root: path.join(external, "workspaces", "task"), revision: "v1" },
    };
    const check = vi.fn(async () =>
      JSON.stringify({ status: "READY", root: external, volumeUuid: "configured-volume" }),
    );
    expect(
      await inspectConfiguredNativeBuildStorage({
        directory: path.join(home, "generic"),
        homeDir: home,
        context,
        check,
      }),
    ).toMatchObject({ status: "ready" });
    expect(await readdir(external)).toEqual(["workspaces"]);
    check.mockResolvedValue(
      JSON.stringify({ status: "READY", root: external, volumeUuid: "changed-volume" }),
    );
    expect(
      await inspectConfiguredNativeBuildStorage({
        directory: path.join(home, "generic"),
        homeDir: home,
        context,
        check,
      }),
    ).toMatchObject({ status: "unknown" });
  } finally {
    await f.close();
  }
});
test("storage with insufficient measured capacity remains unavailable", async () => {
  const f = await fixture();
  try {
    expect(
      await createNativeArtifactExportStorage({
        directory: f.directory,
        minimumFreeBytes: Number.MAX_SAFE_INTEGER,
      }).inspect(f.context),
    ).toMatchObject({ status: "unknown", code: "NATIVE_EXPORT_STORAGE_UNAVAILABLE" });
  } finally {
    await f.close();
  }
});
test("passive enrolled cache inspection matches stable prepared task caches without creating them", async () => {
  const f = await fixture();
  try {
    const home = path.join(f.directory, "home"),
      external = path.join(f.directory, "external");
    await mkdir(path.join(home, ".config"), { recursive: true });
    await mkdir(path.join(external, "workspaces", "task"), { recursive: true });
    await writeFile(
      path.join(home, ".config", "amble-build-volume.json"),
      JSON.stringify({
        schema: 1,
        status: "ACTIVE",
        root: external,
        volumeUuid: "configured-volume",
      }),
    );
    const context = {
      ...f.context,
      workspace: { root: path.join(external, "workspaces", "task"), revision: "v1" },
    };
    const storage = await createConfiguredNativeArtifactExportStorage({
      directory: path.join(home, "generic"),
      homeDir: home,
      check: async () =>
        JSON.stringify({ status: "READY", root: external, volumeUuid: "configured-volume" }),
    });
    const inspection = await storage.inspectionOptions!(context);
    expect(inspection.env).toMatchObject({
      PUB_CACHE: path.join(external, "cache", "task", "pub"),
      GRADLE_USER_HOME: path.join(external, "cache", "task", "gradle"),
    });
    expect(await readdir(external)).toEqual(["workspaces"]);
    const first = await storage.prepare(context, "first"),
      second = await storage.prepare(context, "second");
    expect(first.cacheRoot).toBe(second.cacheRoot);
    expect(inspection.env.PUB_CACHE).toBe(path.join(first.cacheRoot, "pub"));
    expect(inspection.env.GRADLE_USER_HOME).toBe(path.join(second.cacheRoot, "gradle"));
  } finally {
    await f.close();
  }
});
test("generic passive inspection preserves the installed environment", async () => {
  const f = await fixture();
  try {
    const storage = await createConfiguredNativeArtifactExportStorage({
      directory: path.join(f.directory, "generic"),
      homeDir: path.join(f.directory, "missing-home"),
      check: async () => {
        throw new Error("must not run");
      },
    });
    expect(await storage.inspectionOptions!(f.context)).toEqual({ args: [], env: {} });
  } finally {
    await f.close();
  }
});
