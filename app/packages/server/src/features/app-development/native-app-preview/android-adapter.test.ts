import path from "node:path";
import { expect, test, vi } from "vitest";
import {
  AndroidPreviewError,
  createAndroidPreviewAdapter,
  type AndroidAdapterOperations,
  type AndroidTargetLease,
} from "./android-adapter.js";
import { NativeCommandError } from "./command.js";
import { AndroidTargetError } from "./android-target.js";

function fixture(
  overrides: Partial<AndroidAdapterOperations> = {},
  targetOverrides: Partial<AndroidTargetLease> = {},
) {
  const target: AndroidTargetLease = {
    avdName: "Amble_API_36",
    serial: "emulator-5556",
    emulatorPort: 5556,
    acquire: vi.fn(async () => undefined),
    verifyOwnedTarget: vi.fn(async () => true),
    release: vi.fn(async () => undefined),
    ...targetOverrides,
  };
  const metadata = JSON.stringify({
    variantName: "debug",
    elements: [{ type: "SINGLE", outputFile: "app-debug.apk" }],
  });
  const operations: AndroidAdapterOperations = {
    platform: "linux",
    filesystem: {
      realpath: vi.fn(async (file: string) => path.resolve(file)),
      readFile: vi.fn(async () => metadata),
    },
    run: vi.fn(async (_command, args) =>
      args[0] === "dump"
        ? {
            exitCode: 0,
            stdout:
              "package: name='com.example.app'\nlaunchable-activity: name='com.example.MainActivity'\n",
            stderr: "",
          }
        : { exitCode: 0, stdout: "", stderr: "" },
    ),
    ...overrides,
  };
  return { operations, target };
}
function adapter(
  operations: AndroidAdapterOperations,
  target: AndroidTargetLease,
  extra: Record<string, unknown> = {},
) {
  return createAndroidPreviewAdapter({
    rootPath: "/project",
    modulePath: "app",
    variant: "debug",
    target,
    operations,
    ...extra,
  });
}

test("selects the metadata-bound APK and uses the leased serial", async () => {
  const f = fixture();
  const handle = await adapter(f.operations, f.target).start();
  expect(f.operations.run).toHaveBeenCalledWith(
    path.resolve("/project/gradlew"),
    [":app:assembleDebug", "--no-daemon", "-Pandroid.builder.sdkDownload=false"],
    expect.anything(),
  );
  expect(handle.snapshot()).toMatchObject({
    phase: "launched",
    launch: { serial: "emulator-5556", applicationId: "com.example.app" },
  });
  expect(f.operations.run).toHaveBeenCalledWith(
    "adb",
    ["-s", "emulator-5556", "install", "-r", expect.stringMatching(/[\\/]app-debug\.apk$/u)],
    expect.anything(),
  );
});

test("bundled Expo release uses exact release metadata and the same leased emulator", async () => {
  const f = fixture();
  f.operations.filesystem.readFile = vi.fn(async () =>
    JSON.stringify({
      variantName: "release",
      elements: [{ type: "SINGLE", outputFile: "app-release.apk" }],
    }),
  );
  expect(() => adapter(f.operations, f.target, { variant: "release" })).toThrow(
    "ANDROID_INVALID_INPUT",
  );
  const handle = await adapter(f.operations, f.target, {
    variant: "release",
    bundleJavaScript: true,
  }).start();
  expect(f.operations.run).toHaveBeenCalledWith(
    path.resolve("/project/gradlew"),
    [":app:assembleRelease", "--no-daemon", "-Pandroid.builder.sdkDownload=false"],
    expect.anything(),
  );
  expect(f.operations.filesystem.readFile).toHaveBeenCalledWith(
    path.resolve("/project/app/build/outputs/apk/release/output-metadata.json"),
    expect.any(Number),
  );
  expect(handle.snapshot()).toMatchObject({
    phase: "launched",
    launch: { serial: "emulator-5556" },
  });
  await handle.stop();
});

test("qualifies relative activities and coalesces concurrent cleanup", async () => {
  const f = fixture({
    run: vi.fn(async (_command, args) =>
      args[0] === "dump"
        ? {
            exitCode: 0,
            stdout: "package: name='com.example.app'\nlaunchable-activity: name='.MainActivity'\n",
            stderr: "",
          }
        : { exitCode: 0, stdout: "", stderr: "" },
    ),
  });
  const handle = await adapter(f.operations, f.target).start();
  expect(handle.snapshot().launch?.activity).toBe("com.example.app.MainActivity");
  await Promise.all([handle.stop(), handle.stop()]);
  expect(f.target.release).toHaveBeenCalledTimes(1);
});

test("retains failed release ownership so explicit cleanup can retry", async () => {
  const release = vi
    .fn()
    .mockRejectedValueOnce(new Error("private cleanup failure"))
    .mockResolvedValue(undefined);
  const f = fixture({}, { verifyOwnedTarget: async () => false, release });
  const current = adapter(f.operations, f.target);
  await expect(current.start()).rejects.toMatchObject({ code: "ANDROID_CLEANUP_FAILED" });
  await current.stop();
  expect(release).toHaveBeenCalledTimes(2);
});

test("rejects target substitution and never launches", async () => {
  const f = fixture({}, { verifyOwnedTarget: vi.fn(async () => false) });
  await expect(adapter(f.operations, f.target).start()).rejects.toMatchObject({
    code: "ANDROID_TARGET_DENIED",
  });
  expect(f.operations.run).not.toHaveBeenCalledWith(
    "adb",
    expect.arrayContaining(["shell"]),
    expect.anything(),
  );
});

test("preserves typed target and command failures", async () => {
  const targetFailure = fixture(
    {},
    {
      acquire: vi.fn(async () => {
        throw new AndroidTargetError("ANDROID_TARGET_START_FAILED");
      }),
    },
  );
  await expect(
    adapter(targetFailure.operations, targetFailure.target).start(),
  ).rejects.toBeInstanceOf(AndroidTargetError);

  const commandFailure = fixture({
    run: vi.fn(async () => {
      throw new NativeCommandError("NATIVE_COMMAND_TIMEOUT");
    }),
  });
  await expect(
    adapter(commandFailure.operations, commandFailure.target).start(),
  ).rejects.toBeInstanceOf(NativeCommandError);
});

test("rejects symlinked metadata/output through the filesystem gateway", async () => {
  const f = fixture({
    filesystem: { realpath: vi.fn(async () => null), readFile: vi.fn(async () => "") },
  });
  await expect(adapter(f.operations, f.target).start()).rejects.toMatchObject({
    code: "ANDROID_INVALID_INPUT",
  });
});

test("does not construct an adb shell command from injected activity metadata", async () => {
  const f = fixture({
    run: vi.fn(async (_command, args) =>
      args[0] === "dump"
        ? {
            exitCode: 0,
            stdout:
              "package: name='com.example.app'\nlaunchable-activity: name='com.example.MainActivity;reboot'\n",
            stderr: "",
          }
        : { exitCode: 0, stdout: "", stderr: "" },
    ),
  });
  await expect(adapter(f.operations, f.target).start()).rejects.toMatchObject({
    code: "ANDROID_PACKAGE_UNRESOLVED",
  });
});

test("cancellation and cleanup failures remain visible", async () => {
  const f = fixture(
    {
      run: vi.fn(async (command, args, options) => {
        if (command === "adb" && args.includes("install")) {
          options.signal.addEventListener("abort", () => undefined);
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        return args[0] === "dump"
          ? {
              exitCode: 0,
              stdout:
                "package: name='com.example.app'\nlaunchable-activity: name='com.example.MainActivity'\n",
              stderr: "",
            }
          : { exitCode: 0, stdout: "", stderr: "" };
      }),
    },
    {
      acquire: vi.fn(async () => {
        await new Promise((resolve) => setTimeout(resolve, 5));
      }),
      release: vi.fn(async () => {
        throw new Error("cleanup");
      }),
    },
  );
  const controller = new AbortController();
  const running = adapter(f.operations, f.target).start(controller.signal);
  await new Promise((resolve) => setTimeout(resolve, 1));
  controller.abort();
  await expect(running).rejects.toBeInstanceOf(AndroidPreviewError);
  expect(f.target.release).toHaveBeenCalled();
});

test("rejects concurrent and retry starts", async () => {
  const f = fixture();
  const a = adapter(f.operations, f.target);
  const first = a.start();
  await expect(a.start()).rejects.toMatchObject({ code: "ANDROID_INVALID_INPUT" });
  await first;
  await expect(a.start()).rejects.toMatchObject({ code: "ANDROID_INVALID_INPUT" });
});

test("rejects an already-aborted signal before filesystem or process work", async () => {
  const f = fixture();
  const signal = new AbortController();
  signal.abort();
  await expect(adapter(f.operations, f.target).start(signal.signal)).rejects.toMatchObject({
    code: "ANDROID_PREVIEW_CANCELLED",
  });
  expect(f.operations.run).not.toHaveBeenCalled();
});

test("requires canonical wrapper and metadata paths", async () => {
  const f = fixture({
    filesystem: {
      realpath: vi.fn(async (file: string) =>
        file.endsWith("gradlew") ? `${file}-symlink` : path.resolve(file),
      ),
      readFile: vi.fn(async () => ""),
    },
  });
  await expect(adapter(f.operations, f.target).start()).rejects.toMatchObject({
    code: "ANDROID_INVALID_INPUT",
  });
});

test("binds a flavor output metadata path under module outputs", async () => {
  const f = fixture({
    filesystem: {
      realpath: vi.fn(async (file: string) => path.resolve(file)),
      readFile: vi.fn(async () =>
        JSON.stringify({
          variantName: "freeDebug",
          elements: [{ type: "SINGLE", outputFile: "app-debug.apk" }],
        }),
      ),
    },
  });
  const handle = await adapter(f.operations, f.target, {
    variant: "freeDebug",
    metadataRelativePath: "apk/freeDebug/output-metadata.json",
  }).start();
  expect(handle.snapshot().phase).toBe("launched");
});

test("rejects serials that do not match an even emulator port", async () => {
  const f = fixture({}, { serial: "emulator-5555", emulatorPort: 5555 });
  expect(() => adapter(f.operations, f.target)).toThrowError(AndroidPreviewError);
});
