import path from "node:path";
import { expect, test, vi } from "vitest";
import { createSystemNativePreviewDriver } from "./system-driver.js";
import type { FlutterPreviewDriverOptions } from "./flutter-driver.js";
import type { XCTestBuildOptions } from "./xctest-build.js";
import type { XCTestHelperOptions } from "./xctest-helper.js";
const f = vi.hoisted(() => ({
  flutter: vi.fn(),
  build: vi.fn(),
  helper: vi.fn(),
  run: vi.fn(),
  spawn: vi.fn(),
}));
vi.mock("./flutter-driver.js", () => ({
  createFlutterPreviewDriver: (options: FlutterPreviewDriverOptions) => f.flutter(options),
}));
vi.mock("./xctest-build.js", () => ({
  createXCTestBuildFactory: (options: XCTestBuildOptions) => f.build(options),
}));
vi.mock("./xctest-helper.js", () => ({
  createXCTestInputBridgeFactory: (options: XCTestHelperOptions) => f.helper(options),
}));
vi.mock("./android-driver.js", () => ({ createSystemAndroidPreviewDriver: () => ({}) }));
vi.mock("./ios-driver.js", () => ({ createSystemIosPreviewDriver: () => ({}) }));
vi.mock("./command.js", () => ({ runNativeCommand: (...args: unknown[]) => f.run(...args) }));
vi.mock("../../../utils/project-process.js", () => ({
  spawnOwnedPipedProcess: (...args: unknown[]) => f.spawn(...args),
}));
test("Flutter-specific XCTest build and runner use verified storage and the same launcher", async () => {
  f.build.mockReturnValue({ prepare: vi.fn() });
  f.helper.mockReturnValue({ start: vi.fn() });
  f.flutter.mockImplementation((options: FlutterPreviewDriverOptions) => options.native);
  f.run.mockResolvedValue({ exitCode: 0, stdout: "", stderr: "" });
  createSystemNativePreviewDriver({
    managedRoot: path.resolve("default-managed"),
    environment: {},
  });
  const options = f.flutter.mock.calls[0]![0] as FlutterPreviewDriverOptions;
  const storage = {
    managedRoot: path.resolve("external-managed"),
    environment: { TMPDIR: "/external/tmp", GRADLE_USER_HOME: "/external/gradle" },
    launcher: {
      executable: path.resolve("verified-launcher"),
      args: ["run", "task", "--"],
      workspaceRoot: path.resolve("project"),
    },
  };
  options.createFlutterInputBridge!(storage);
  const build = f.build.mock.calls.at(-1)![0] as XCTestBuildOptions;
  const helper = f.helper.mock.calls.at(-1)![0] as XCTestHelperOptions;
  expect(build.managedRoot).toBe(path.join(storage.managedRoot, "xctest-builds-v1"));
  expect(helper.ipcRoot).toBe(path.join(storage.managedRoot, "xctest-sessions-v1"));
  const command = {
    cwd: path.resolve("project"),
    env: {},
    signal: new AbortController().signal,
    timeoutMs: 1000,
  };
  await build.run!("xcodebuild", ["-project", "/external/helper.xcodeproj"], command);
  expect(f.run).toHaveBeenCalledWith(
    storage.launcher.executable,
    ["run", "task", "--", "xcodebuild", "-project", "/external/helper.xcodeproj"],
    expect.objectContaining({ env: storage.environment }),
  );
  helper.spawn!("xcodebuild", ["test-without-building"], { cwd: command.cwd, env: {} });
  expect(f.spawn).toHaveBeenCalledWith(
    storage.launcher.executable,
    ["run", "task", "--", "xcodebuild", "test-without-building"],
    expect.objectContaining({ env: storage.environment }),
  );
});
