import { afterEach, expect, test, vi } from "vitest";
import { mkdir, realpath, writeFile, readFile, symlink } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { ReplayReadiness } from "./replay-readiness.js";
import * as processOwner from "../../../utils/project-process.js";
import * as editorOwner from "./replay-editor.js";
import type { TrustedReplayEditorRuntime } from "./replay-editor.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const fixtures: { root: string; readiness: ReplayReadiness; abort: AbortController }[] = [];
afterEach(async () => {
  for (const ownedFixture of fixtures.splice(0)) {
    ownedFixture.abort.abort();
    await ownedFixture.readiness.dispose();
    await removeTempDir(ownedFixture.root);
  }
  vi.restoreAllMocks();
});
async function fixture(injectRuntime = true) {
  const root = await realpath(await createTempDir("amble-replay-ready-", { cleanup: "manual" }));
  const home = path.join(root, "private");
  await mkdir(home, { mode: 0o700 });
  const entry = path.join(root, "emitted-editor.js");
  await writeFile(entry, "export const fixedEntry = true;\n");
  const descriptor = {
    entryPoint: entry,
    entryPointHash: createHash("sha256")
      .update(await readFile(entry))
      .digest("hex"),
  };
  let allowed = true;
  let version = "git version 2.49.0";
  let descriptorGone = false;
  const abort = new AbortController();
  const changed = vi.fn();
  const factory = vi.fn(async () => {
    if (descriptorGone) throw new Error("GIT_TOOLS_EDITOR_UNAVAILABLE");
    return descriptor;
  });
  const gitVersion = vi.fn(async () => version);
  const readiness = new ReplayReadiness({
    home,
    signal: abort.signal,
    authorize: async () => allowed,
    changed,
    trustedRuntime: injectRuntime ? factory : undefined,
    gitVersion,
  });
  fixtures.push({ root, readiness, abort });
  return {
    root,
    home,
    entry,
    descriptor,
    readiness,
    abort,
    changed,
    factory,
    gitVersion,
    deny: () => {
      allowed = false;
    },
    gone: () => {
      descriptorGone = true;
    },
    oldGit: () => {
      version = "git version 2.44.0";
    },
  };
}
test("settled Node readiness checks artifacts/storage/Git without writing a journal or launching the editor", async () => {
  const f = await fixture();
  expect(f.readiness.available).toBe(false);
  expect(await f.readiness.refresh()).toBe(true);
  expect(f.readiness.available).toBe(true);
  expect(f.changed).toHaveBeenCalledExactlyOnceWith(true);
  expect(f.gitVersion).toHaveBeenCalledOnce();
  expect(existsSync(path.join(f.home, "git-tools-replay"))).toBe(false);
  const descriptor = await f.readiness.trustedRuntime();
  expect(descriptor.selfNode?.kind).toBe("node");
  expect(descriptor.loader).toBeUndefined();
});
test("authority denial precedes descriptor/storage/Git reads and late denial never delivers readiness", async () => {
  const f = await fixture();
  f.deny();
  expect(await f.readiness.refresh()).toBe(false);
  expect(f.factory).not.toHaveBeenCalled();
  expect(f.gitVersion).not.toHaveBeenCalled();
  const g = await fixture();
  g.gitVersion.mockImplementation(async () => {
    g.deny();
    return "git version 2.49.0";
  });
  expect(await g.readiness.refresh()).toBe(false);
  expect(g.readiness.available).toBe(false);
  expect(g.changed).not.toHaveBeenCalledWith(true);
});
test("missing/replaced emitted entry and unavailable Git floor never advertise true or adopt replacement", async () => {
  const f = await fixture();
  f.gone();
  expect(await f.readiness.refresh()).toBe(false);
  expect(f.gitVersion).not.toHaveBeenCalled();
  const g = await fixture();
  g.oldGit();
  expect(await g.readiness.refresh()).toBe(false);
  const h = await fixture();
  expect(await h.readiness.refresh()).toBe(true);
  await writeFile(h.entry, "export const changedEntry = true;\n");
  await expect(h.readiness.trustedRuntime()).rejects.toThrow("EDITOR_RUNTIME_DENIED");
  expect(h.readiness.available).toBe(false);
  expect(await h.readiness.refresh()).toBe(false);
  const withdrawn = await fixture();
  expect(await withdrawn.readiness.refresh()).toBe(true);
  withdrawn.gone();
  await expect(withdrawn.readiness.trustedRuntime()).rejects.toThrow("EDITOR_UNAVAILABLE");
  expect(withdrawn.readiness.available).toBe(false);
});
test("private namespace junction is denied without reading/writing foreign journal data", async () => {
  const f = await fixture();
  const foreign = path.join(f.root, "foreign");
  await mkdir(foreign);
  await writeFile(path.join(foreign, "retained.json"), "foreign unchanged");
  await symlink(
    foreign,
    path.join(f.home, "git-tools-replay"),
    process.platform === "win32" ? "junction" : "dir",
  );
  expect(await f.readiness.refresh()).toBe(false);
  expect(f.gitVersion).not.toHaveBeenCalled();
  expect(await readFile(path.join(foreign, "retained.json"), "utf8")).toBe("foreign unchanged");
});
test("unqualified Electron and trusted TS-loader fixtures do not substitute for production Node qualification", async () => {
  const f = await fixture(false);
  const previous = Object.getOwnPropertyDescriptor(process.versions, "electron");
  Object.defineProperty(process.versions, "electron", { configurable: true, value: "unqualified" });
  try {
    expect(await f.readiness.refresh()).toBe(false);
    expect(f.factory).not.toHaveBeenCalled();
    expect(f.gitVersion).not.toHaveBeenCalled();
  } finally {
    if (previous) Object.defineProperty(process.versions, "electron", previous);
    else Reflect.deleteProperty(process.versions, "electron");
  }
  const g = await fixture();
  const loader = path.join(g.root, "fixture-loader.js");
  await writeFile(loader, "export default {};\n");
  g.factory.mockImplementation(async () => ({
    ...g.descriptor,
    loader: {
      path: loader,
      hash: createHash("sha256")
        .update(await readFile(loader))
        .digest("hex"),
    },
  }));
  expect(await g.readiness.refresh()).toBe(false);
});
test("retirement while the fixed Git version read is pending cancels admission and awaits the owned port", async () => {
  const f = await fixture();
  let release!: () => void;
  let started!: () => void;
  const entered = new Promise<void>((resolve) => {
    started = resolve;
  });
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  f.gitVersion.mockImplementation(async () => {
    started();
    await pending;
    return "git version 2.49.0";
  });
  const checking = f.readiness.refresh();
  await entered;
  f.abort.abort();
  expect(f.readiness.available).toBe(false);
  release();
  expect(await checking).toBe(false);
  await f.readiness.dispose();
  expect(f.changed).not.toHaveBeenCalledWith(true);
});
test.runIf(process.platform === "win32")(
  "missing owned Windows helper denies readiness before a Git child",
  async () => {
    const f = await fixture();
    vi.spyOn(processOwner, "projectJobHelperPath").mockReturnValue(
      path.join(f.root, "missing-owned-helper.exe"),
    );
    expect(await f.readiness.refresh()).toBe(false);
    expect(f.gitVersion).not.toHaveBeenCalled();
    expect(f.readiness.available).toBe(false);
  },
);
test.runIf(process.platform !== "win32")(
  "nonprivate existing journal namespace denies without fixing its mode or writing data",
  async () => {
    const f = await fixture();
    await mkdir(path.join(f.home, "git-tools-replay"), { mode: 0o755 });
    expect(await f.readiness.refresh()).toBe(false);
    expect(f.gitVersion).not.toHaveBeenCalled();
  },
);

test("Electron admission requires the injected qualified owner and preserves final authority fences (mocked artifact owner)", async () => {
  const prior = Object.getOwnPropertyDescriptor(process.versions, "electron");
  Object.defineProperty(process.versions, "electron", {
    value: "fixture-electron",
    configurable: true,
  });
  try {
    const f = await fixture();
    // This case exercises admission composition, not native/fuse/archive qualification.
    vi.spyOn(editorOwner, "qualifyReplayEditorRuntime").mockImplementation(async (factory) =>
      factory(),
    );
    vi.spyOn(editorOwner, "validateReplayEditorRuntime").mockResolvedValue(undefined);
    const runtime: TrustedReplayEditorRuntime = {
      ...f.descriptor,
      verifyArchiveEntry: async () => true,
      selfNode: {
        kind: "electron",
        executable: { path: process.execPath, sha256: "a".repeat(64) },
        entry: {
          path: f.entry,
          sha256: f.descriptor.entryPointHash,
          archive: { path: path.join(f.root, "app.asar"), sha256: "b".repeat(64) },
        },
        fuseRunAsNode: "enabled",
      },
    };
    f.factory.mockResolvedValue(runtime);
    expect(await f.readiness.refresh()).toBe(true);
    expect(f.gitVersion).toHaveBeenCalledOnce();
    f.deny();
    await expect(f.readiness.trustedRuntime()).rejects.toThrow("GIT_TOOLS_DENIED");
    const g = await fixture();
    g.factory.mockResolvedValue({ ...runtime, verifyArchiveEntry: undefined });
    expect(await g.readiness.refresh()).toBe(false);
    expect(g.gitVersion).not.toHaveBeenCalled();
    const installed = vi.spyOn(editorOwner, "installedReplayEditorRuntime");
    const controller = new AbortController();
    const noOwner = new ReplayReadiness({
      home: f.home,
      signal: controller.signal,
      authorize: async () => true,
      gitVersion: async () => {
        throw new Error("unexpected Git");
      },
    });
    expect(await noOwner.refresh()).toBe(false);
    expect(installed).not.toHaveBeenCalled();
    await noOwner.dispose();
  } finally {
    if (prior) Object.defineProperty(process.versions, "electron", prior);
    else Reflect.deleteProperty(process.versions, "electron");
  }
});
