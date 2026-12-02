import { describe, expect, test, vi } from "vitest";
import { createExpoPreviewDriver } from "./expo-driver.js";
import type { NativeWorkspaceDriver } from "./workspace-host.js";
import type { inspectNativeProjectStructure } from "./discovery.js";

function fixture(platform: NodeJS.Platform = "win32") {
  const controller = new AbortController();
  const stopNative = vi.fn(async () => {});
  const stopMetro = vi.fn(async () => {});
  const native = {
    inspect: vi.fn(async () => ({
      targets: [],
      requirements: [],
      setupRequired: false,
    })),
    launch: vi.fn(async () => ({
      viewport: { width: 300, height: 600 },
      leaseSignal: controller.signal,
      capture: vi.fn(),
      input: vi.fn(),
      stop: stopNative,
    })),
  } as unknown as NativeWorkspaceDriver;
  const run = vi.fn(async () => ({
    exitCode: 0,
    stdout: '{"slug":"example"}',
    stderr: "",
  }));
  const metro = vi.fn(async () => ({
    signal: controller.signal,
    stop: stopMetro,
    restart: vi.fn(async (_signal: AbortSignal) => {}),
  }));
  const inspect = vi.fn(async () => ({
    cli: "/project/node_modules/expo/bin/cli",
    developmentClient: true,
  }));
  const structure = vi.fn<typeof inspectNativeProjectStructure>(async () => ({
    rootPath: "/project",
    targets: [],
  }));
  const driver = createExpoPreviewDriver({
    native,
    run,
    metro,
    inspect,
    structure,
    environment: {},
    platform,
  });
  const input = {
    root: "/project",
    signal: controller.signal,
    authorize: () => true,
    workspaceId: "workspace",
    targetId: "expo_android",
    phase: vi.fn(),
  };
  return {
    driver,
    input,
    native,
    run,
    metro,
    inspect,
    structure,
    stopNative,
    stopMetro,
    controller,
  };
}

describe("Expo native project preparation", () => {
  test("selected bundled Android embeds JavaScript without starting Metro or evaluating development URLs", async () => {
    const f = fixture();
    f.structure.mockResolvedValue({
      rootPath: "/project",
      targets: [
        { platform: "android", kind: "android-gradle", projectPath: "android", displayName: "App" },
      ],
    });
    const running = await f.driver.launch({ ...f.input, updateMode: "bundled" });
    expect(f.metro).not.toHaveBeenCalled();
    expect(f.run.mock.calls.some((call) => call[1]?.includes("config"))).toBe(false);
    expect(f.native.launch).toHaveBeenCalledWith(
      expect.objectContaining({
        expo: { androidApp: true, developmentServerUrl: undefined, bundleJavaScript: true },
      }),
    );
    await running.stop();
    expect(f.stopNative).toHaveBeenCalledOnce();
    expect(f.stopMetro).not.toHaveBeenCalled();
  });
  test("selected iOS live mode uses the native Debug path and packager replacement without relaunch", async () => {
    const f = fixture("darwin");
    f.structure.mockResolvedValue({
      rootPath: "/project",
      targets: [
        {
          platform: "ios",
          kind: "ios-xcode-project",
          projectPath: "ios/App.xcodeproj",
          displayName: "App",
        },
      ],
    });
    vi.mocked(f.native.inspect).mockResolvedValue({
      targets: [{ id: "ios_target", platform: "ios", label: "iPhone", variants: [], schemes: [] }],
      requirements: [],
      setupRequired: false,
    });
    const running = await f.driver.launch({ ...f.input, targetId: "expo_ios", updateMode: "live" });
    expect(f.native.launch).toHaveBeenCalledWith(
      expect.objectContaining({ expo: expect.objectContaining({ bundleJavaScript: false }) }),
    );
    await running.restartPackager?.(new AbortController().signal);
    expect((await f.metro.mock.results[0]!.value).restart).toHaveBeenCalledOnce();
    expect(f.native.launch).toHaveBeenCalledOnce();
    await running.stop();
  });
  test("configuration and dependency invalidation cannot silently compile a stale Expo project", async () => {
    const f = fixture();
    await expect(
      f.driver.launch({
        ...f.input,
        updateMode: "live",
        changes: {
          action: "prepare",
          changes: [{ path: "package.json", type: "update" }],
          truncated: false,
        },
      }),
    ).rejects.toThrow("NATIVE_PREVIEW_PREPARATION_REQUIRED");
    expect(f.run).not.toHaveBeenCalled();
    expect(f.metro).not.toHaveBeenCalled();
    expect(f.native.launch).not.toHaveBeenCalled();
  });
  test("selected iOS mode admits destinations for one project and scheme despite unavailable Android tools", async () => {
    const f = fixture("darwin");
    f.structure.mockResolvedValue({
      rootPath: "/project",
      targets: [
        {
          platform: "ios",
          kind: "ios-xcode-project",
          projectPath: "ios/App.xcodeproj",
          displayName: "App",
        },
      ],
    });
    vi.mocked(f.native.inspect).mockResolvedValue({
      targets: ["newest", "older"].map((id) => ({
        id,
        platform: "ios" as const,
        label: id,
        variants: [],
        schemes: ["App"],
        buildSelectionKey: "project-app-scheme-app",
      })),
      requirements: [
        {
          id: "android-sdk",
          platform: "android",
          label: "Android SDK",
          status: "missing",
          detail: "Install Android SDK",
        },
      ],
      setupRequired: true,
    });
    const running = await f.driver.launch({
      ...f.input,
      targetId: "expo_ios",
      updateMode: "bundled",
    });
    expect(f.native.launch).toHaveBeenCalledWith(expect.objectContaining({ targetId: "newest" }));
    await running.stop();
  });
  test.each(["different-scheme", "missing-ios-tool", "legacy"])(
    "iOS selection still rejects %s",
    async (reason) => {
      const f = fixture("darwin");
      f.structure.mockResolvedValue({
        rootPath: "/project",
        targets: [
          {
            platform: "ios",
            kind: "ios-xcode-project",
            projectPath: "ios/App.xcodeproj",
            displayName: "App",
          },
        ],
      });
      vi.mocked(f.native.inspect).mockResolvedValue({
        targets: ["first", "second"].map((id) => ({
          id,
          platform: "ios" as const,
          label: id,
          variants: [],
          schemes: ["App"],
          buildSelectionKey: reason === "different-scheme" ? id : "same-project-and-scheme",
        })),
        requirements:
          reason === "missing-ios-tool"
            ? [
                {
                  id: "xcode",
                  platform: "ios",
                  label: "Xcode",
                  status: "missing",
                  detail: "Install Xcode",
                },
              ]
            : [],
        setupRequired: reason === "missing-ios-tool",
      });
      await expect(
        f.driver.launch({
          ...f.input,
          targetId: "expo_ios",
          ...(reason === "legacy" ? {} : { updateMode: "bundled" as const }),
        }),
      ).rejects.toThrow("NATIVE_PREVIEW_UNAVAILABLE");
      expect(f.native.launch).not.toHaveBeenCalled();
      if (reason === "legacy") expect(f.stopMetro).toHaveBeenCalledOnce();
    },
  );
  test("missing iOS preparation never installs CocoaPods during launch", async () => {
    const f = fixture("darwin");
    await expect(
      f.driver.launch({ ...f.input, targetId: "expo_ios", updateMode: "live" }),
    ).rejects.toThrow("NATIVE_PREVIEW_PREPARATION_REQUIRED");
    expect(f.run).not.toHaveBeenCalled();
    expect(f.metro).not.toHaveBeenCalled();
  });
  test("Wear opt-in reuses an existing native module without project generation or Metro", async () => {
    const f = fixture();
    const watch = {
      id: "wearos_target",
      platform: "wearos" as const,
      label: "Wear",
      viewOnly: true,
      variants: ["debug"],
      schemes: [],
    };
    vi.mocked(f.native.inspect).mockResolvedValue({
      targets: [watch],
      requirements: [],
      setupRequired: false,
    });
    await f.driver.inspect(f.input);
    expect(f.native.inspect).not.toHaveBeenCalled();
    expect(await f.driver.inspect({ ...f.input, includeWearos: true })).toMatchObject({
      targets: [{ id: "expo_android" }, watch],
    });
    expect(f.native.inspect).toHaveBeenCalledWith(expect.objectContaining({ includeWearos: true }));
    await f.driver.launch({ ...f.input, targetId: watch.id });
    expect(f.native.launch).toHaveBeenCalledWith(expect.objectContaining({ targetId: watch.id }));
    expect(f.run).not.toHaveBeenCalled();
    expect(f.metro).not.toHaveBeenCalled();
  });
  test("watch opt-in composes generated native targets without generating a project or starting Metro", async () => {
    const f = fixture();
    const watch = {
      id: "watchos_target",
      platform: "watchos" as const,
      label: "Watch",
      viewOnly: true,
      variants: [],
      schemes: ["Watch"],
    };
    vi.mocked(f.native.inspect).mockResolvedValue({
      targets: [watch],
      requirements: [
        {
          id: "watch-runtime",
          platform: "watchos",
          label: "Watch runtime",
          status: "ready",
          detail: "",
        },
      ],
      setupRequired: false,
    });
    await f.driver.inspect(f.input);
    expect(f.native.inspect).not.toHaveBeenCalled();
    expect(await f.driver.inspect({ ...f.input, includeWatchos: true })).toMatchObject({
      targets: [{ id: "expo_android" }, watch],
    });
    expect(f.run).not.toHaveBeenCalled();
    expect(f.metro).not.toHaveBeenCalled();
    await f.driver.launch({ ...f.input, targetId: watch.id });
    expect(f.native.launch).toHaveBeenCalledWith(expect.objectContaining({ targetId: watch.id }));
    expect(f.metro).not.toHaveBeenCalled();
  });
  test("inspection offers project-specific preparation without executing config or starting Metro", async () => {
    const f = fixture();
    expect(await f.driver.inspect(f.input)).toMatchObject({
      targets: [{ id: "expo_android" }],
      setupRequired: false,
    });
    expect(f.run).not.toHaveBeenCalled();
    expect(f.metro).not.toHaveBeenCalled();
  });
  test("denial precedes project inspection and execution", async () => {
    const f = fixture();
    await expect(f.driver.launch({ ...f.input, authorize: () => false })).rejects.toThrow(
      "NATIVE_TARGET_DENIED",
    );
    expect(f.inspect).not.toHaveBeenCalled();
    expect(f.run).not.toHaveBeenCalled();
  });
  test("generates only missing native files and owns Metro through stop", async () => {
    const f = fixture();
    const running = await f.driver.launch(f.input);
    expect(f.run.mock.calls[0]?.[1]).toEqual([
      "/project/node_modules/expo/bin/cli",
      "prebuild",
      "--platform",
      "android",
      "--no-install",
    ]);
    expect(f.native.launch).toHaveBeenCalledWith(
      expect.objectContaining({
        expo: {
          androidApp: true,
          developmentServerUrl:
            "exp+example://expo-development-client/?url=http%3A%2F%2F127.0.0.1%3A8081",
        },
      }),
    );
    await running.stop();
    expect(f.stopNative).toHaveBeenCalledOnce();
    expect(f.stopMetro).toHaveBeenCalledOnce();
  });
  test("a failed native build cleans the leased Metro server", async () => {
    const f = fixture();
    vi.mocked(f.native.launch).mockRejectedValue(new Error("NATIVE_PREVIEW_FAILED"));
    await expect(f.driver.launch(f.input)).rejects.toThrow("NATIVE_PREVIEW_FAILED");
    expect(f.stopMetro).toHaveBeenCalledOnce();
  });
  test("existing native folders are retained", async () => {
    const f = fixture();
    f.structure.mockResolvedValue({
      rootPath: "/project",
      targets: [
        {
          platform: "android",
          kind: "android-gradle",
          projectPath: "android",
          displayName: "App",
        },
      ],
    } as never);
    await f.driver.launch(f.input);
    expect(f.run.mock.calls.every((call) => !call[1]?.includes("prebuild"))).toBe(true);
  });
  test("revocation after preparation prevents Metro and native launch", async () => {
    const f = fixture();
    f.run.mockImplementation(async () => {
      f.controller.abort();
      return { exitCode: 0, stdout: "", stderr: "" };
    });
    await expect(f.driver.launch(f.input)).rejects.toThrow("NATIVE_TARGET_DENIED");
    expect(f.metro).not.toHaveBeenCalled();
    expect(f.native.launch).not.toHaveBeenCalled();
  });
});
