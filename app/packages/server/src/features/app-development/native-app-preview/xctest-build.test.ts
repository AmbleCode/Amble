import { mkdir, readdir, realpath, readFile, rm, writeFile, symlink } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { createXCTestBuildFactory } from "./xctest-build.js";
import { stageXCTestSource, XCTEST_SOURCE_FILES } from "./xctest-source.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
afterEach(async () => Promise.all(roots.splice(0).map((root) => removeTempDir(root))));

async function fixture() {
  const root = await createTempDir("amble-xctest-build-", { cleanup: "manual" });
  roots.push(root);
  const source = path.join(root, "source");
  await mkdir(path.join(source, "AmblePreview.xcodeproj", "xcshareddata", "xcschemes"), {
    recursive: true,
  });
  await writeFile(path.join(source, "AmblePreview.xcodeproj", "project.pbxproj"), "PBXProject");
  await writeFile(
    path.join(
      source,
      "AmblePreview.xcodeproj",
      "xcshareddata",
      "xcschemes",
      "AmblePreview.xcscheme",
    ),
    "<Scheme/>",
  );
  await writeFile(path.join(source, "AmblePreviewTests.swift"), "import XCTest");
  return { root, source, managed: path.join(root, "managed") };
}

function runner() {
  const run = vi.fn(
    async (
      _executable: string,
      args: readonly string[],
      options: { cwd: string; signal: AbortSignal },
    ) => {
      if (args[0] === "-version")
        return { exitCode: 0, stdout: "Xcode 27.0\nBuild version 27A1", stderr: "" };
      await mkdir(path.join(options.cwd, "../../managed-placeholder"), { recursive: true }).catch(
        () => undefined,
      );
      const buildRoot = args[args.indexOf("-derivedDataPath") + 1]!;
      await mkdir(path.join(buildRoot, "Build", "Products", "Debug-iphonesimulator"), {
        recursive: true,
      });
      await writeFile(
        path.join(
          buildRoot,
          "Build",
          "Products",
          "AmblePreview_iphonesimulator27.0-arm64.xctestrun",
        ),
        "xctestrun",
      );
      return { exitCode: 0, stdout: "", stderr: "" };
    },
  );
  return run;
}

test("rejects non-Mac hosts before reading the helper source", async () => {
  const f = await fixture();
  const read = vi.fn();
  const factory = createXCTestBuildFactory({
    managedRoot: f.managed,
    sourceRoot: f.source,
    environment: {},
    platform: "win32",
    filesystem: { realpath, readFile: read, list: vi.fn() },
  });
  await expect(factory.prepare(new AbortController().signal)).rejects.toThrow(
    "IOS_XCTEST_UNSUPPORTED_HOST",
  );
  expect(read).not.toHaveBeenCalled();
});

test("hashes the pinned source namespace and returns the generated test run", async () => {
  const f = await fixture();
  const first = await createXCTestBuildFactory({
    managedRoot: f.managed,
    sourceRoot: f.source,
    environment: {},
    platform: "darwin",
    architecture: "arm64",
    run: runner(),
  }).prepare(new AbortController().signal);
  await writeFile(
    path.join(f.source, "AmblePreviewTests.swift"),
    "import XCTest\nfinal class Updated: XCTestCase {}",
  );
  const second = await createXCTestBuildFactory({
    managedRoot: f.managed,
    sourceRoot: f.source,
    environment: {},
    platform: "darwin",
    architecture: "arm64",
    run: runner(),
  }).prepare(new AbortController().signal);
  expect(first.root).not.toBe(second.root);
  expect(path.basename(second.testRunPath)).toMatch(/^AmblePreview.*\.xctestrun$/u);
});

test("cancels an in-flight build through the injected command", async () => {
  const f = await fixture();
  let started!: () => void;
  const run = vi.fn(
    async (_executable: string, args: readonly string[], options: { signal: AbortSignal }) => {
      if (args[0] === "-version") return { exitCode: 0, stdout: "Xcode 27.0", stderr: "" };
      await new Promise<void>((resolve) => {
        started = resolve;
        options.signal.addEventListener("abort", resolve, { once: true });
      });
      throw new Error("canceled");
    },
  );
  const factory = createXCTestBuildFactory({
    managedRoot: f.managed,
    sourceRoot: f.source,
    environment: {},
    platform: "darwin",
    run,
  });
  const controller = new AbortController();
  const pending = factory.prepare(controller.signal);
  await vi.waitFor(() => expect(run).toHaveBeenCalledTimes(2));
  controller.abort();
  started();
  await expect(pending).rejects.toThrow();
});

test("canceled queued work releases its turn for the next build", async () => {
  const f = await fixture();
  let releaseFirst!: () => void;
  let buildCount = 0;
  const run = vi.fn(
    async (_executable: string, args: readonly string[], _options: { signal: AbortSignal }) => {
      if (args[0] === "-version")
        return { exitCode: 0, stdout: "Xcode 27.0\nBuild version 27A1", stderr: "" };
      buildCount++;
      if (buildCount === 1)
        await new Promise<void>((resolve) => {
          releaseFirst = resolve;
        });
      const buildRoot = args[args.indexOf("-derivedDataPath") + 1]!;
      await mkdir(path.join(buildRoot, "Build", "Products"), { recursive: true });
      await writeFile(path.join(buildRoot, "Build", "Products", "AmblePreview.xctestrun"), "x");
      return { exitCode: 0, stdout: "", stderr: "" };
    },
  );
  const factory = createXCTestBuildFactory({
    managedRoot: f.managed,
    sourceRoot: f.source,
    environment: {},
    platform: "darwin",
    run,
  });
  const first = factory.prepare(new AbortController().signal);
  await vi.waitFor(() => expect(buildCount).toBe(1));
  const canceled = new AbortController();
  const second = factory.prepare(canceled.signal);
  canceled.abort();
  await expect(second).rejects.toThrow("IOS_XCTEST_CANCELLED");
  const third = factory.prepare(new AbortController().signal);
  await Promise.resolve();
  expect(buildCount).toBe(1);
  releaseFirst();
  await first;
  await third;
  expect(buildCount).toBe(2);
});

test("rejects a source file whose canonical path escapes the helper root", async () => {
  const f = await fixture();
  const outside = path.join(f.root, "outside");
  const filesystem = {
    realpath: async (candidate: string) =>
      candidate.endsWith("AmblePreviewTests.swift") ? outside : realpath(candidate),
    readFile: async (filePath: string) => readFile(filePath),
    list: async (directory: string) =>
      (await readdir(directory, { withFileTypes: true })).map((entry) => ({
        name: entry.name,
        isDirectory: entry.isDirectory(),
        isSymbolicLink: entry.isSymbolicLink(),
      })),
  };
  const factory = createXCTestBuildFactory({
    managedRoot: f.managed,
    sourceRoot: f.source,
    environment: {},
    platform: "darwin",
    filesystem,
    run: runner(),
  });
  await expect(factory.prepare(new AbortController().signal)).rejects.toThrow(
    "IOS_XCTEST_SOURCE_ESCAPE",
  );
});

test("stages packed helper bytes before passing real paths to Xcode", async () => {
  const f = await fixture();
  const packedRoot = path.join(f.root, "app.asar", "native", "xctest-preview");
  const bytes = await Promise.all(
    XCTEST_SOURCE_FILES.map((file) => readFile(path.join(f.source, file))),
  );
  const run = runner();
  const factory = createXCTestBuildFactory({
    managedRoot: f.managed,
    sourceRoot: packedRoot,
    environment: {},
    platform: "darwin",
    run,
    filesystem: {
      realpath: async (candidate) =>
        candidate.startsWith(packedRoot) ? candidate : realpath(candidate),
      readFile: async (candidate) =>
        bytes[XCTEST_SOURCE_FILES.findIndex((file) => path.join(packedRoot, file) === candidate)]!,
      list: async (directory) =>
        (await readdir(directory, { withFileTypes: true })).map((entry) => ({
          name: entry.name,
          isDirectory: entry.isDirectory(),
          isSymbolicLink: entry.isSymbolicLink(),
        })),
    },
  });
  const first = await factory.prepare(new AbortController().signal);
  await factory.prepare(new AbortController().signal);
  for (const [, args, options] of run.mock.calls) {
    expect(options.cwd).not.toContain("app.asar");
    expect(await realpath(options.cwd)).toBe(options.cwd);
    if (args.includes("-project"))
      expect(args[args.indexOf("-project") + 1]).toBe(
        path.join(first.root, "source", "AmblePreview.xcodeproj"),
      );
  }
  expect(await readFile(path.join(first.root, "source", "AmblePreviewTests.swift"))).toEqual(
    bytes[2],
  );
});

test("rejects linked and tampered helper staging entries without modifying their destinations", async () => {
  const f = await fixture();
  const bytes = await Promise.all(
    XCTEST_SOURCE_FILES.map((file) => readFile(path.join(f.source, file))),
  );
  const signal = new AbortController().signal;
  const canonical = await realpath(f.root);
  const root = await stageXCTestSource(canonical, bytes, signal);
  const file = path.join(root, "AmblePreviewTests.swift");
  await writeFile(file, "tampered");
  await expect(stageXCTestSource(canonical, bytes, signal)).rejects.toThrow(
    "IOS_XCTEST_BUILD_INVALID",
  );
  await rm(file);
  const outside = path.join(f.root, "outside.swift");
  await writeFile(outside, "keep");
  await symlink(outside, file);
  await expect(stageXCTestSource(canonical, bytes, signal)).rejects.toThrow(
    "IOS_XCTEST_BUILD_ESCAPE",
  );
  expect(await readFile(outside, "utf8")).toBe("keep");
  await rm(root, { recursive: true });
  await symlink(f.source, root);
  await expect(stageXCTestSource(canonical, bytes, signal)).rejects.toThrow(
    "IOS_XCTEST_BUILD_ESCAPE",
  );
});
