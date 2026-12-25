import { expect, test, vi } from "vitest";
import { IdeController, type IdeDependencies } from "./controller.js";
import { createIdeHandler } from "./handlers.js";
import { ideArtifact, ideReleaseVersion } from "./catalog.js";

function fixture(overrides: Partial<IdeDependencies> = {}) {
  const deps: IdeDependencies = {
    version: "fixture-release",
    downloadBytes: 100,
    inspect: vi.fn().mockResolvedValue({ state: "missing" }),
    prepare: vi.fn().mockResolvedValue("/managed/node"),
    confirmInstall: vi.fn().mockResolvedValue(true),
    chooseFolder: vi.fn().mockResolvedValue("/chosen/project"),
    confirmRemove: vi.fn().mockResolvedValue(true),
    confirmStop: vi.fn().mockResolvedValue(true),
    remove: vi.fn().mockResolvedValue(undefined),
    holdViewEngine: vi.fn(() => () => {}),
    runtime: {
      open: vi.fn().mockResolvedValue(undefined),
      stop: vi.fn().mockResolvedValue(undefined),
    },
    ...overrides,
  };
  return { deps, controller: new IdeController(deps) };
}

test("status reads never download; installation waits for native consent and coalesces requests", async () => {
  let consent!: (yes: boolean) => void;
  const f = fixture({
    confirmInstall: vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          consent = resolve;
        }),
    ),
  });
  await vi.waitFor(() => expect(f.controller.get().phase).toBe("available"));
  expect(f.deps.prepare).not.toHaveBeenCalled();
  f.controller.request("install");
  f.controller.request("install");
  await vi.waitFor(() => expect(f.deps.confirmInstall).toHaveBeenCalledOnce());
  expect(f.deps.prepare).not.toHaveBeenCalled();
  consent(false);
  await vi.waitFor(() => expect(f.controller.get().phase).toBe("available"));
  expect(f.deps.prepare).not.toHaveBeenCalled();
  await f.controller.close();
});

test("verified install opens only the native-selected folder and rechecks engine integrity", async () => {
  const f = fixture();
  await vi.waitFor(() => expect(f.controller.get().phase).toBe("available"));
  f.controller.request("install");
  await vi.waitFor(() => expect(f.controller.get().installed).toBe(true));
  vi.mocked(f.deps.inspect).mockResolvedValue({ state: "verified", executable: "/managed/node" });
  f.controller.request("open");
  await vi.waitFor(() => expect(f.controller.get().phase).toBe("running"));
  expect(f.deps.runtime.open).toHaveBeenCalledWith(
    "/managed/node",
    "/chosen/project",
    expect.any(Function),
  );
  f.controller.request("remove");
  expect(f.deps.remove).not.toHaveBeenCalled();
  vi.mocked(f.deps.confirmStop).mockResolvedValue(false);
  f.controller.request("stop");
  await vi.waitFor(() => expect(f.controller.get().phase).toBe("running"));
  expect(f.deps.runtime.stop).not.toHaveBeenCalled();
  await f.controller.close();
});

test("the embedded page releases the window only after an accepted close", async () => {
  const f = fixture({
    inspect: vi.fn().mockResolvedValue({ state: "verified", executable: "/managed/node" }),
  });
  await vi.waitFor(() => expect(f.controller.get().installed).toBe(true));
  f.controller.request("open");
  await vi.waitFor(() => expect(f.controller.get().phase).toBe("running"));
  vi.mocked(f.deps.confirmStop).mockResolvedValueOnce(false);
  await expect(f.controller.stopForEmbeddedPage()).resolves.toBe(false);
  expect(f.deps.runtime.stop).not.toHaveBeenCalled();
  expect(f.controller.get().phase).toBe("running");
  await expect(f.controller.stopForEmbeddedPage()).resolves.toBe(true);
  expect(f.deps.runtime.stop).toHaveBeenCalled();
  await f.controller.close();
});

test("corrupt engine is not launched and failures contain only diagnostic codes", async () => {
  const f = fixture({
    inspect: vi.fn().mockResolvedValue({ state: "verified", executable: "/managed/node" }),
  });
  await vi.waitFor(() => expect(f.controller.get().phase).toBe("installed"));
  vi.mocked(f.deps.inspect).mockResolvedValue({ state: "invalid" });
  f.controller.request("open");
  await vi.waitFor(() => expect(f.controller.get().code).toBe("TOOL_RUNTIME_CORRUPT"));
  expect(f.controller.get().installed).toBe(false);
  expect(f.deps.runtime.open).not.toHaveBeenCalled();
  await f.controller.close();
});

test("cancel aborts the download and disposal prevents a delayed consent from installing", async () => {
  const prepare = vi.fn(
    (signal: AbortSignal) =>
      new Promise<string>((_resolve, reject) =>
        signal.addEventListener("abort", () => reject(new Error("aborted"))),
      ),
  );
  const f = fixture({ prepare });
  await vi.waitFor(() => expect(f.controller.get().phase).toBe("available"));
  f.controller.request("install");
  await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce());
  f.controller.request("cancel");
  await vi.waitFor(() => expect(f.controller.get().phase).toBe("available"));
  expect(f.controller.get().installed).toBe(false);
  await f.controller.close();
});

test("IPC denies before parsing and rejects renderer paths, URLs and extra arguments", async () => {
  const f = fixture();
  const denied = createIdeHandler(f.controller, () => false);
  expect(() => denied({}, null)).toThrow("PREVIEW_IPC_DENIED");
  const allowed = createIdeHandler(f.controller, () => true);
  for (const input of [
    { action: "open", path: "/outside" },
    { action: "install", url: "https://evil.invalid" },
    { action: "execute" },
    null,
  ]) {
    expect(() => allowed({}, input)).toThrow("TOOL_RUNTIME_SOURCE");
  }
  expect(f.deps.prepare).not.toHaveBeenCalled();
  await f.controller.close();
});

test("catalog pins platform-specific official downloads and excludes unsupported architectures", () => {
  for (const [platform, arch, version] of [
    ["win32", "x64", "1.135.06055"],
    ["darwin", "arm64", "1.135.06055"],
    ["darwin", "x64", "1.135.06055"],
    ["linux", "x64", "1.135.06055"],
    ["linux", "arm64", "1.135.06055"],
  ]) {
    const artifact = ideArtifact(platform, arch)!;
    expect(ideReleaseVersion(platform, arch)).toBe(version);
    expect(artifact.version).toBe(`${version}-${platform}-${arch}`);
    expect(artifact.url).toBe(
      `https://github.com/VSCodium/vscodium/releases/download/${version}/vscodium-reh-web-${platform}-${arch}-${version}.tar.gz`,
    );
    expect(artifact.sha256).toMatch(/^[0-9a-f]{64}$/);
  }
  expect(ideArtifact("win32", "arm64")).toBeNull();
  expect(ideArtifact("android", "arm64")).toBeNull();
});

test("status reports the admitted target release throughout install and launch", async () => {
  const f = fixture({ version: "target-release" });
  await vi.waitFor(() => expect(f.controller.get().phase).toBe("available"));
  expect(f.controller.get().version).toBe("target-release");
  f.controller.request("install");
  await vi.waitFor(() => expect(f.controller.get().phase).toBe("installed"));
  expect(f.controller.get().version).toBe("target-release");
  vi.mocked(f.deps.inspect).mockResolvedValue({ state: "verified", executable: "/managed/node" });
  f.controller.request("open");
  await vi.waitFor(() => expect(f.controller.get().phase).toBe("running"));
  expect(f.controller.get().version).toBe("target-release");
  await f.controller.close();
});

test("a window closed during startup never becomes a phantom running IDE", async () => {
  const f = fixture({
    inspect: vi.fn().mockResolvedValue({ state: "verified", executable: "/managed/node" }),
  });
  vi.mocked(f.deps.runtime.open).mockImplementation(async (_node, _folder, onExit) => {
    onExit();
  });
  await vi.waitFor(() => expect(f.controller.get().phase).toBe("installed"));
  f.controller.request("open");
  await vi.waitFor(() => expect(f.deps.runtime.open).toHaveBeenCalledOnce());
  expect(f.controller.get().phase).toBe("installed");
  f.controller.request("stop");
  expect(f.deps.confirmStop).not.toHaveBeenCalled();
  await f.controller.close();
});

test("shutdown during integrity checking cannot launch an engine after disposal", async () => {
  const f = fixture({
    inspect: vi.fn().mockResolvedValue({ state: "verified", executable: "/managed/node" }),
  });
  await vi.waitFor(() => expect(f.controller.get().phase).toBe("installed"));
  let finish!: (result: { state: "verified"; executable: string }) => void;
  vi.mocked(f.deps.inspect).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  f.controller.request("open");
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  const closing = f.controller.close();
  finish({ state: "verified", executable: "/managed/node" });
  await closing;
  expect(f.deps.runtime.open).not.toHaveBeenCalled();
});

test("a natural window close while confirmation waits cannot restore running status", async () => {
  const f = fixture({
    inspect: vi.fn().mockResolvedValue({ state: "verified", executable: "/managed/node" }),
  });
  let exit!: () => void;
  vi.mocked(f.deps.runtime.open).mockImplementation(async (_node, _folder, onExit) => {
    exit = onExit;
  });
  await vi.waitFor(() => expect(f.controller.get().phase).toBe("installed"));
  f.controller.request("open");
  await vi.waitFor(() => expect(f.controller.get().phase).toBe("running"));
  let confirm!: (value: boolean) => void;
  vi.mocked(f.deps.confirmStop).mockImplementation(
    () =>
      new Promise((resolve) => {
        confirm = resolve;
      }),
  );
  f.controller.request("stop");
  await vi.waitFor(() => expect(confirm).toBeTypeOf("function"));
  exit();
  confirm(false);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(f.controller.get().phase).toBe("installed");
  await f.controller.close();
});

test("installing over a damaged download clears it before downloading again", async () => {
  const f = fixture({ inspect: vi.fn().mockResolvedValue({ state: "invalid" }) });
  await vi.waitFor(() => expect(f.controller.get().phase).toBe("failed"));
  f.controller.request("install");
  await vi.waitFor(() => expect(f.controller.get().phase).toBe("installed"));
  expect(vi.mocked(f.deps.remove).mock.invocationCallOrder[0]).toBeLessThan(
    vi.mocked(f.deps.prepare).mock.invocationCallOrder[0]!,
  );
  await f.controller.close();
});

test("removal is refused while either engine runs, and never stops one", async () => {
  const release = vi.fn();
  const holdViewEngine = vi.fn<IdeDependencies["holdViewEngine"]>(() => null);
  const f = fixture({
    inspect: vi.fn().mockResolvedValue({ state: "verified", executable: "/managed/node" }),
    holdViewEngine,
  });
  await vi.waitFor(() => expect(f.controller.get().installed).toBe(true));

  expect(f.controller.request("remove")).toMatchObject({
    phase: "installed",
    code: "IDE_IN_USE",
  });
  holdViewEngine.mockReturnValue(release);
  f.controller.request("open");
  expect(f.controller.request("remove").code).toBe("IDE_IN_USE");
  await vi.waitFor(() => expect(f.controller.get().phase).toBe("running"));
  expect(f.controller.request("remove").code).toBe("IDE_IN_USE");
  expect(f.deps.confirmRemove).not.toHaveBeenCalled();
  expect(f.deps.runtime.stop).not.toHaveBeenCalled();
  expect(f.deps.remove).not.toHaveBeenCalled();

  f.controller.request("stop");
  await vi.waitFor(() => expect(f.controller.get().phase).toBe("installed"));
  f.controller.request("remove");
  await vi.waitFor(() => expect(f.controller.get().installed).toBe(false));
  expect(f.deps.remove).toHaveBeenCalledOnce();
  expect(release).toHaveBeenCalledOnce();
  await f.controller.close();
});
