import { EventEmitter } from "node:events";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import {
  launchConfiguredApp,
  canLaunchConfiguredApp,
  configuredAppLauncher,
} from "./app-launcher.js";
import { StreamSourceRegistry } from "./source-registry.js";

const fixture = vi.hoisted(() => ({
  openPath: vi.fn(async () => ""),
  shortcut: vi.fn(async () => null as string | null),
  spawn: vi.fn(),
  execFile: vi.fn(),
  stat: vi.fn(),
  readFile: vi.fn(),
  realpath: vi.fn(),
}));
vi.mock("electron", () => ({ shell: { openPath: fixture.openPath } }));
vi.mock("node:child_process", () => ({ spawn: fixture.spawn, execFile: fixture.execFile }));
vi.mock("node:fs/promises", () => ({
  stat: fixture.stat,
  readFile: fixture.readFile,
  realpath: fixture.realpath,
}));
vi.mock("./app-icons.js", () => ({ findWindowsAppShortcut: fixture.shortcut }));
const app = {
  id: "saved",
  kind: "file" as const,
  targetRef: join(tmpdir(), "Apps", "Unity.exe"),
  displayLabel: "Unity",
};

beforeEach(() => {
  vi.clearAllMocks();
  fixture.openPath.mockResolvedValue("");
  fixture.shortcut.mockResolvedValue(null);
  fixture.stat.mockResolvedValue({ isDirectory: () => true, isFile: () => true, size: 50 });
  fixture.readFile.mockResolvedValue("m_EditorVersion: 6000.0.1f1\n");
  fixture.realpath.mockImplementation(async (value: string) => value);
  fixture.execFile.mockImplementation((_executable, _arguments, _options, callback) =>
    callback(null, "Studio Main\n", ""),
  );
});

test("opens the saved file and rejects shell syntax, source handles and stale configuration", async () => {
  await launchConfiguredApp(app, () => true);
  expect(fixture.openPath).toHaveBeenCalledExactlyOnceWith(app.targetRef);
  for (const targetRef of ["window:123:0", "github-desktop; other", "github-desktop --flag"]) {
    const command = { ...app, kind: "command" as const, targetRef };
    expect(canLaunchConfiguredApp(command)).toBe(false);
    await expect(launchConfiguredApp(command, () => true)).rejects.toThrow("STREAM_UNAVAILABLE");
  }
  await expect(launchConfiguredApp(app, () => false)).rejects.toThrow("STREAM_REVOKED");
  expect(fixture.openPath).toHaveBeenCalledTimes(1);
});

test.runIf(process.platform === "win32")(
  "resolves the saved GUI alias through its unique installed shortcut",
  async () => {
    fixture.shortcut.mockResolvedValue("C:/Start Menu/GitHub Desktop.lnk");
    await launchConfiguredApp({ ...app, kind: "command", targetRef: "github-desktop" }, () => true);
    expect(fixture.openPath).toHaveBeenCalledExactlyOnceWith("C:/Start Menu/GitHub Desktop.lnk");
    expect(fixture.spawn).not.toHaveBeenCalled();
  },
);

test("a simple command starts without a shell and does not wait for the GUI process to exit", async () => {
  const child = Object.assign(new EventEmitter(), { unref: vi.fn() });
  fixture.spawn.mockImplementation(() => {
    queueMicrotask(() => child.emit("spawn"));
    return child;
  });
  await launchConfiguredApp({ ...app, kind: "command", targetRef: "saved-app" }, () => true);
  expect(fixture.spawn).toHaveBeenCalledWith(
    "saved-app",
    [],
    expect.objectContaining({ shell: false, stdio: "ignore" }),
  );
  expect(child.unref).toHaveBeenCalledOnce();
});

test("OS failures are redacted", async () => {
  fixture.openPath.mockResolvedValue("Could not open C:/private/account/file.exe");
  await expect(launchConfiguredApp(app, () => true)).rejects.toThrow(/^STREAM_UNAVAILABLE$/);
});

test.runIf(process.platform === "win32")(
  "Unity uses the recorded editor and passes the project as one argument",
  async () => {
    const child = Object.assign(new EventEmitter(), { unref: vi.fn() });
    fixture.spawn.mockImplementation(() => {
      queueMicrotask(() => child.emit("spawn"));
      return child;
    });
    const project = { ...app, kind: "unity-project" as const, targetRef: "C:/Projects/My Game" };
    await launchConfiguredApp(project, () => true);
    expect(fixture.spawn).toHaveBeenCalledWith(
      join(
        process.env.ProgramFiles ?? "C:\\Program Files",
        "Unity",
        "Hub",
        "Editor",
        "6000.0.1f1",
        "Editor",
        "Unity.exe",
      ),
      ["-projectPath", project.targetRef],
      expect.objectContaining({ shell: false }),
    );
    expect(fixture.openPath).not.toHaveBeenCalled();
    fixture.readFile.mockResolvedValue("m_EditorVersion: ../../other\n");
    await expect(launchConfiguredApp(project, () => true)).rejects.toThrow("STREAM_UNAVAILABLE");
    expect(fixture.spawn).toHaveBeenCalledTimes(1);
  },
);

test("registry denies screens and unknown sources, deduplicates starts, and reuses open windows", async () => {
  let open = false;
  const launch = vi.fn(async () => {});
  const registry = new StreamSourceRegistry(
    async () => (open ? { rawSourceId: "window:1:0" } : null),
    undefined,
    undefined,
    { canLaunch: () => true, launch },
  );
  await registry.refresh([app]);
  expect(registry.list()[0]).toMatchObject({ available: false, launchAvailable: true });
  expect(await registry.launch("desktop-screen-1")).toMatchObject({ status: "denied" });
  expect(await registry.launch("unknown")).toMatchObject({ status: "denied" });
  expect(await registry.launch(app.id, () => false)).toMatchObject({ status: "denied" });
  await Promise.all([registry.launch(app.id), registry.launch(app.id)]);
  expect(launch).toHaveBeenCalledTimes(1);
  open = true;
  await registry.refresh([app]);
  expect(await registry.launch(app.id)).toEqual({ status: "started" });
  expect(launch).toHaveBeenCalledTimes(1);
  registry.dispose();
  expect(await registry.launch(app.id)).toMatchObject({ status: "denied" });
});

test("configuration replacement or disposal invalidates a launch still resolving locally", async () => {
  let release!: () => void;
  let valid!: () => boolean;
  const registry = new StreamSourceRegistry(async () => null, undefined, undefined, {
    canLaunch: () => true,
    launch: async (_app, isCurrent) => {
      valid = isCurrent;
      await new Promise<void>((resolve) => {
        release = resolve;
      });
    },
  });
  await registry.refresh([app]);
  const pending = registry.launch(app.id);
  expect(valid()).toBe(true);
  await registry.refresh([{ ...app, targetRef: "C:/Apps/Other.exe" }]);
  expect(valid()).toBe(false);
  release();
  expect(await pending).toMatchObject({ code: "STREAM_REVOKED" });
});

test("a stale launch failure cannot remove the replacement app's duplicate-start guard", async () => {
  let rejectOld!: (error: Error) => void;
  const launch = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectOld = reject;
        }),
    )
    .mockResolvedValue(undefined);
  const registry = new StreamSourceRegistry(async () => null, undefined, undefined, {
    canLaunch: () => true,
    launch,
  });
  await registry.refresh([app]);
  const oldStart = registry.launch(app.id);
  await registry.refresh([{ ...app, targetRef: "C:/Apps/Replacement.exe" }]);
  expect(await registry.launch(app.id)).toEqual({ status: "started" });
  rejectOld(new Error("old launch failed"));
  expect(await oldStart).toMatchObject({ status: "denied" });
  expect(await registry.launch(app.id)).toEqual({ status: "started" });
  expect(launch).toHaveBeenCalledTimes(2);
  registry.dispose();
});

const blendDocument = {
  projectId: "cad-project",
  kind: "file" as const,
  projectRoot: join(tmpdir(), "approved-cad"),
  absolutePath: join(tmpdir(), "approved-cad", "Models", "bracket with spaces.blend"),
};
const blender = {
  ...app,
  projectTool: "blender",
  projectLaunch: {
    target: "file" as const,
    arguments: ["--disable-autoexec", "{file}"],
    extensions: [".blend"],
  },
};

test("Blender opens only the approved .blend with fixed GUI arguments and a detached lifetime", async () => {
  const child = Object.assign(new EventEmitter(), { unref: vi.fn() });
  fixture.spawn.mockImplementation(() => {
    queueMicrotask(() => child.emit("spawn"));
    return child;
  });
  await launchConfiguredApp(blender, () => true, blendDocument);
  expect(fixture.spawn).toHaveBeenCalledExactlyOnceWith(
    app.targetRef,
    ["--disable-autoexec", blendDocument.absolutePath],
    expect.objectContaining({
      shell: false,
      detached: true,
      stdio: "ignore",
      cwd: blendDocument.projectRoot,
    }),
  );
  expect(child.unref).toHaveBeenCalledOnce();
  expect(fixture.openPath).not.toHaveBeenCalled();
});

test("document arguments require explicit tool selection, an exact saved executable and supported file", async () => {
  for (const invalidApp of [
    app,
    { ...app, projectTool: "soma" as const },
    { ...blender, kind: "command" as const, targetRef: "blender --background" },
    { ...blender, kind: "command" as const, targetRef: "blender" },
    { ...blender, targetRef: join(tmpdir(), "Blender.lnk") },
  ]) {
    expect(configuredAppLauncher.canLaunchDocument(invalidApp)).toBe(false);
    await expect(launchConfiguredApp(invalidApp, () => true, blendDocument)).rejects.toThrow(
      /^STREAM_UNAVAILABLE$/,
    );
  }
  for (const absolutePath of [
    join(tmpdir(), "outside.blend"),
    join(blendDocument.projectRoot, "script.py"),
    "--python-expr",
    `${blendDocument.absolutePath}\0`,
  ])
    await expect(
      launchConfiguredApp(blender, () => true, { ...blendDocument, absolutePath }),
    ).rejects.toThrow(/^STREAM_UNAVAILABLE$/);
  expect(fixture.spawn).not.toHaveBeenCalled();
  expect(fixture.openPath).not.toHaveBeenCalled();
});

test("owner-saved profiles open project folders and files in arbitrary explicitly selected native apps", async () => {
  const child = Object.assign(new EventEmitter(), { unref: vi.fn() });
  fixture.spawn.mockImplementation(() => {
    queueMicrotask(() => child.emit("spawn"));
    return child;
  });
  const project = {
    ...blendDocument,
    kind: "project" as const,
    absolutePath: blendDocument.projectRoot,
  };
  await launchConfiguredApp(
    {
      ...app,
      projectTool: "unity",
      projectLaunch: { target: "project", arguments: ["-projectPath", "{project}"] },
    },
    () => true,
    project,
  );
  expect(fixture.spawn.mock.calls[0]?.[1]).toEqual(["-projectPath", project.projectRoot]);
  const design = {
    ...blendDocument,
    absolutePath: join(blendDocument.projectRoot, "My design.psd"),
  };
  await launchConfiguredApp(
    {
      ...app,
      projectTool: "photoshop",
      projectLaunch: { target: "file", arguments: ["{file}"], extensions: [".psd"] },
    },
    () => true,
    design,
  );
  expect(fixture.spawn.mock.calls[1]?.[1]).toEqual([design.absolutePath]);
  for (const projectLaunch of [
    { target: "file" as const, arguments: ["--file={file}"] },
    { target: "file" as const, arguments: ["{file}", "{unknown}"] },
    { target: "project" as const, arguments: ["{project}", "{file}"] },
    { target: "file" as const, arguments: ["--python", "script.py"] },
  ])
    await expect(
      launchConfiguredApp({ ...app, projectLaunch }, () => true, design),
    ).rejects.toThrow(/^STREAM_UNAVAILABLE$/);
  await expect(launchConfiguredApp(blender, () => true, project)).rejects.toThrow(
    /^STREAM_UNAVAILABLE$/,
  );
  expect(fixture.spawn).toHaveBeenCalledTimes(2);
});

test("canonical document/root replacement and lost authority deny before native dispatch", async () => {
  for (const changedPath of [blendDocument.projectRoot, blendDocument.absolutePath]) {
    fixture.realpath.mockImplementation(async (value: string) =>
      value === changedPath ? join(tmpdir(), "replaced.blend") : value,
    );
    await expect(launchConfiguredApp(blender, () => true, blendDocument)).rejects.toThrow(
      /^STREAM_UNAVAILABLE$/,
    );
  }
  fixture.realpath.mockImplementation(async (value: string) => value);
  await expect(launchConfiguredApp(blender, () => false, blendDocument)).rejects.toThrow(
    /^STREAM_REVOKED$/,
  );
  let current = true;
  fixture.realpath.mockImplementation(async (value: string) => {
    if (value === blendDocument.absolutePath) current = false;
    return value;
  });
  await expect(launchConfiguredApp(blender, () => current, blendDocument)).rejects.toThrow(
    /^STREAM_REVOKED$/,
  );
  fixture.stat.mockRejectedValue(new Error("C:/private/path could not be read"));
  await expect(launchConfiguredApp(blender, () => true, blendDocument)).rejects.toThrow(
    /^STREAM_UNAVAILABLE$/,
  );
  expect(fixture.spawn).not.toHaveBeenCalled();
});

test("macOS selected app bundle uses only its declared, contained native executable", async () => {
  const originalPlatform = process.platform;
  Object.defineProperty(process, "platform", { value: "darwin" });
  try {
    const child = Object.assign(new EventEmitter(), { unref: vi.fn() });
    fixture.spawn.mockImplementation(() => {
      queueMicrotask(() => child.emit("spawn"));
      return child;
    });
    const bundle = { ...blender, targetRef: join(tmpdir(), "Selected Blender.app") };
    await launchConfiguredApp(bundle, () => true, blendDocument);
    expect(fixture.spawn.mock.calls[0]?.[0]).toBe(
      join(bundle.targetRef, "Contents", "MacOS", "Studio Main"),
    );
    expect(fixture.execFile).toHaveBeenCalledWith(
      "/usr/bin/plutil",
      [
        "-extract",
        "CFBundleExecutable",
        "raw",
        "-o",
        "-",
        join(bundle.targetRef, "Contents", "Info.plist"),
      ],
      expect.objectContaining({ timeout: 2000, maxBuffer: 1024 }),
      expect.any(Function),
    );
    for (const invalidName of ["../../other", "subdir/other", "other\ninjected", "..", ""]) {
      fixture.execFile.mockImplementation((_executable, _arguments, _options, callback) =>
        callback(null, invalidName, ""),
      );
      await expect(launchConfiguredApp(bundle, () => true, blendDocument)).rejects.toThrow(
        /^STREAM_UNAVAILABLE$/,
      );
    }
    fixture.execFile.mockImplementation((_executable, _arguments, _options, callback) =>
      callback(null, "Studio Main\n", ""),
    );
    fixture.realpath.mockImplementation(async (value: string) =>
      value.endsWith("Studio Main") ? join(tmpdir(), "outside-executable") : value,
    );
    await expect(launchConfiguredApp(bundle, () => true, blendDocument)).rejects.toThrow(
      /^STREAM_UNAVAILABLE$/,
    );
    expect(fixture.spawn).toHaveBeenCalledTimes(1);
  } finally {
    Object.defineProperty(process, "platform", { value: originalPlatform });
  }
});

const macFileApp = {
  ...app,
  targetRef: join(tmpdir(), "Selected Studio.app"),
  projectTool: "photoshop",
  projectLaunch: { target: "file" as const, arguments: ["{file}"], extensions: [".psd"] },
};
const designDocument = {
  ...blendDocument,
  absolutePath: join(blendDocument.projectRoot, "My design.psd"),
};

test("macOS file-only profile sends the approved document to the exact saved app through LaunchServices", async () => {
  const originalPlatform = process.platform;
  Object.defineProperty(process, "platform", { value: "darwin" });
  try {
    const child = Object.assign(new EventEmitter(), { unref: vi.fn(), kill: vi.fn() });
    fixture.spawn.mockReturnValue(child);
    const canonicalBundle = join(tmpdir(), "Canonical Selected Studio.app");
    fixture.realpath.mockImplementation(async (value: string) =>
      value === macFileApp.targetRef ? canonicalBundle : value,
    );
    let accepted = false;
    const opening = launchConfiguredApp(macFileApp, () => true, designDocument).then(() => {
      accepted = true;
      return accepted;
    });
    await vi.waitFor(() => expect(fixture.spawn).toHaveBeenCalledOnce());
    expect(fixture.spawn).toHaveBeenCalledWith(
      "/usr/bin/open",
      ["-a", canonicalBundle, designDocument.absolutePath],
      expect.objectContaining({ shell: false, detached: true, cwd: designDocument.projectRoot }),
    );
    expect(fixture.execFile).not.toHaveBeenCalled();
    child.emit("spawn");
    await Promise.resolve();
    expect(accepted).toBe(false);
    child.emit("exit", 0);
    await opening;
    expect(accepted).toBe(true);
    expect(child.unref).toHaveBeenCalledOnce();
    expect(child.kill).not.toHaveBeenCalled();
  } finally {
    Object.defineProperty(process, "platform", { value: originalPlatform });
  }
});

test.each([1, null])(
  "macOS opening helper exit %s is not reported as an accepted launch",
  async (code) => {
    const originalPlatform = process.platform;
    Object.defineProperty(process, "platform", { value: "darwin" });
    try {
      const child = Object.assign(new EventEmitter(), { unref: vi.fn(), kill: vi.fn() });
      fixture.spawn.mockReturnValue(child);
      const opening = launchConfiguredApp(macFileApp, () => true, designDocument).catch(
        (error: Error) => error,
      );
      await vi.waitFor(() => expect(fixture.spawn).toHaveBeenCalledOnce());
      child.emit("spawn");
      child.emit("exit", code);
      expect(await opening).toMatchObject({ message: "STREAM_UNAVAILABLE" });
      expect(child.kill).not.toHaveBeenCalled();
    } finally {
      Object.defineProperty(process, "platform", { value: originalPlatform });
    }
  },
);

test("macOS document opening rechecks authority after the helper exits", async () => {
  const originalPlatform = process.platform;
  Object.defineProperty(process, "platform", { value: "darwin" });
  try {
    const child = Object.assign(new EventEmitter(), { unref: vi.fn(), kill: vi.fn() });
    fixture.spawn.mockReturnValue(child);
    let current = true;
    const opening = launchConfiguredApp(macFileApp, () => current, designDocument).catch(
      (error: Error) => error,
    );
    await vi.waitFor(() => expect(fixture.spawn).toHaveBeenCalledOnce());
    current = false;
    child.emit("exit", 0);
    expect(await opening).toMatchObject({ message: "STREAM_REVOKED" });
    expect(child.kill).not.toHaveBeenCalled();
  } finally {
    Object.defineProperty(process, "platform", { value: originalPlatform });
  }
});

test("macOS opening helper timeout reports an unknown result without retrying or stopping the GUI", async () => {
  const originalPlatform = process.platform;
  Object.defineProperty(process, "platform", { value: "darwin" });
  vi.useFakeTimers();
  try {
    const child = Object.assign(new EventEmitter(), { unref: vi.fn(), kill: vi.fn() });
    fixture.spawn.mockReturnValue(child);
    const opening = launchConfiguredApp(macFileApp, () => true, designDocument).catch(
      (error: Error) => error,
    );
    await vi.waitFor(() => expect(fixture.spawn).toHaveBeenCalledOnce());
    child.emit("spawn");
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await opening).toMatchObject({ message: "STREAM_UNAVAILABLE" });
    expect(child.kill).toHaveBeenCalledExactlyOnceWith();
    expect(fixture.spawn).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
    Object.defineProperty(process, "platform", { value: originalPlatform });
  }
});

test("macOS file opening still denies changed canonical documents before OS dispatch", async () => {
  const originalPlatform = process.platform;
  Object.defineProperty(process, "platform", { value: "darwin" });
  try {
    fixture.realpath.mockImplementation(async (value: string) =>
      value === designDocument.absolutePath ? join(tmpdir(), "private.psd") : value,
    );
    await expect(launchConfiguredApp(macFileApp, () => true, designDocument)).rejects.toThrow(
      /^STREAM_UNAVAILABLE$/,
    );
    expect(fixture.spawn).not.toHaveBeenCalled();
    expect(fixture.execFile).not.toHaveBeenCalled();
  } finally {
    Object.defineProperty(process, "platform", { value: originalPlatform });
  }
});

test("document launch deduplicates per file and does not infer its identity from an open window", async () => {
  const launch = vi.fn(async () => {});
  const registry = new StreamSourceRegistry(
    async () => ({ rawSourceId: "window:1:0" }),
    undefined,
    undefined,
    { ...configuredAppLauncher, launch },
  );
  await registry.refresh([blender]);
  expect(registry.list()[0]).toMatchObject({
    projectTool: "blender",
    documentLaunchAvailable: true,
  });
  const anotherDocument = {
    ...blendDocument,
    absolutePath: join(blendDocument.projectRoot, "b.blend"),
  };
  await Promise.all([
    registry.launch(app.id, () => true, blendDocument),
    registry.launch(app.id, () => true, blendDocument),
    registry.launch(app.id, () => true, anotherDocument),
  ]);
  expect(launch).toHaveBeenCalledTimes(2);
  await registry.refresh([{ ...app, projectTool: "soma" }]);
  expect(registry.list()[0]).toMatchObject({ projectTool: "soma", documentLaunchAvailable: false });
  expect(await registry.launch(app.id, () => true, blendDocument)).toMatchObject({
    status: "denied",
  });
  expect(await registry.launch(app.id)).toEqual({ status: "started" });
  registry.dispose();
});

test("changing and restoring a saved profile cannot revive an in-flight launch", async () => {
  let valid!: () => boolean;
  let finish!: () => void;
  const registry = new StreamSourceRegistry(async () => null, undefined, undefined, {
    ...configuredAppLauncher,
    launch: async (_app, isCurrent) => {
      valid = isCurrent;
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
    },
  });
  await registry.refresh([blender]);
  const pending = registry.launch(app.id, () => true, blendDocument);
  await registry.refresh([
    {
      ...blender,
      projectLaunch: { ...blender.projectLaunch, arguments: ["--foreground", "{file}"] },
    },
  ]);
  await registry.refresh([blender]);
  expect(valid()).toBe(false);
  finish();
  expect(await pending).toMatchObject({ code: "STREAM_REVOKED" });
  registry.dispose();
});
