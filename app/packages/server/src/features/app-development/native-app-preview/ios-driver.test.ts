import type { CarPlayScreen } from "./carplay.js";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createSystemIosPreviewDriver } from "./ios-driver.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});
async function fixture() {
  const root = await createTempDir("amble-ios-driver-", { cleanup: "manual" });
  roots.push(root);
  const source = path.join(root, "source");
  const schemes = path.join(source, "App.xcodeproj", "xcshareddata", "xcschemes");
  await mkdir(schemes, { recursive: true });
  for (const name of ["App", "Other"])
    await writeFile(
      path.join(schemes, `${name}.xcscheme`),
      '<Scheme><LaunchAction buildConfiguration="Debug"><BuildableProductRunnable><BuildableReference BuildableIdentifier="primary" BuildableName="App.app"/></BuildableProductRunnable></LaunchAction></Scheme>',
    );
  return { root, source };
}

function macFixtureDriver(
  root: string,
  runtimeVersion = "27.0",
  watchEnabled = false,
  carPlay?: CarPlayScreen,
) {
  const runtimeIdentifier = `com.apple.CoreSimulator.SimRuntime.iOS-${runtimeVersion.replaceAll(".", "-")}`;
  const deviceIdentifier = "com.apple.CoreSimulator.SimDeviceType.iPhone-16";
  const watchRuntime = "com.apple.CoreSimulator.SimRuntime.watchOS-27-0";
  const watchDevice = "com.apple.CoreSimulator.SimDeviceType.Apple-Watch-Series-11-46mm";
  const run = vi.fn(async (_executable: string, args: readonly string[]) => {
    if (args[0] === "-version")
      return { exitCode: 0, stdout: "Xcode 27.0\nBuild version 27A1", stderr: "" };
    if (args[0] === "-checkFirstLaunchStatus") return { exitCode: 0, stdout: "", stderr: "" };
    if (args[0] === "--find") return { exitCode: 0, stdout: "/usr/bin/simctl", stderr: "" };
    if (args.join(" ").includes("runtimes"))
      return {
        exitCode: 0,
        stdout: JSON.stringify({
          runtimes: [
            ...(watchEnabled
              ? [
                  {
                    identifier: watchRuntime,
                    version: "27.0",
                    isAvailable: true,
                    supportedArchitectures: ["arm64"],
                    supportedDeviceTypes: [{ identifier: watchDevice }],
                  },
                ]
              : []),
            {
              identifier: runtimeIdentifier,
              version: runtimeVersion,
              isAvailable: true,
              supportedArchitectures: ["arm64"],
              supportedDeviceTypes: [{ identifier: deviceIdentifier }],
            },
          ],
        }),
        stderr: "",
      };
    if (args.join(" ").includes("devicetypes"))
      return {
        exitCode: 0,
        stdout: JSON.stringify({
          devicetypes: [
            { identifier: deviceIdentifier, name: "iPhone 16" },
            ...(watchEnabled ? [{ identifier: watchDevice, name: "Apple Watch Series 11" }] : []),
          ],
        }),
        stderr: "",
      };
    if (args.join(" ").includes("devices"))
      return {
        exitCode: 0,
        stdout: JSON.stringify({
          devices: { [runtimeIdentifier]: [{ name: "iPhone 16", isAvailable: true }] },
        }),
        stderr: "",
      };
    return { exitCode: 0, stdout: "", stderr: "" };
  });
  const schemeXml = (name: string) =>
    `<Scheme><LaunchAction buildConfiguration="Debug"><BuildableProductRunnable><BuildableReference BuildableIdentifier="primary" BuildableName="${name}.app"${watchEnabled && name === "Other" ? ` BlueprintIdentifier="${"A".repeat(24)}" ReferencedContainer="container:App.xcodeproj"` : ""}/></BuildableProductRunnable></LaunchAction></Scheme>`;
  const selectionGateway = {
    listContainers: vi.fn(async () => ["App.xcodeproj"]),
    list: vi.fn(async () => ["App.xcscheme", "Other.xcscheme"]),
    read: vi.fn(async (_projectRoot: string, relativePath: string) =>
      relativePath.endsWith("project.pbxproj")
        ? `{ objects = { ${"A".repeat(24)} = { isa = PBXNativeTarget; buildConfigurationList = LIST; }; LIST = { buildConfigurations = (DEBUG); }; DEBUG = { name = Debug; buildSettings = { SDKROOT = watchos; }; }; }; }`
        : schemeXml(relativePath.includes("Other") ? "Other" : "App"),
    ),
  };
  const launch = vi.fn(async (input: { scheme: string; runtime: string; deviceType: string }) => ({
    viewport: { width: 390, height: 844 },
    leaseSignal: new AbortController().signal,
    capture: vi.fn(),
    input: vi.fn(),
    stop: vi.fn(async () => undefined),
    selected: input,
  }));
  const ios = createSystemIosPreviewDriver({
    carPlay,
    managedRoot: path.join(root, "managed"),
    environment: {},
    runtime: runtimeIdentifier,
    deviceType: deviceIdentifier,
    platform: "darwin",
    architecture: "arm64",
    inputBridge: { start: vi.fn() },
    watchEnabled,
    selectionGateway,
    run,
    launch: launch as never,
  });
  return { ios, run, launch };
}

describe("system iOS preview driver", () => {
  it("lists simulator destinations as host devices, never physical devices", async () => {
    const f = await fixture();
    const { ios, run } = macFixtureDriver(f.root);
    const devices = await ios.inspectDevices!({
      root: f.source,
      signal: new AbortController().signal,
      authorize: () => true,
    });
    expect(devices.devices).toEqual([
      {
        id: expect.stringMatching(/^[a-f0-9]{20}$/u),
        platform: "ios",
        label: "iPhone 16 / iOS 27.0",
      },
    ]);
    expect(run.mock.calls.some(([, args]) => args.join(" ").includes("devices"))).toBe(false);
    expect(run.mock.calls.some(([, args]) => args.join(" ").includes("devicetypes"))).toBe(true);
  });

  it("resolves exact project and scheme for export when no simulator runtime is installed", async () => {
    const f = await fixture();
    const { ios, run, launch } = macFixtureDriver(f.root);
    const original = run.getMockImplementation()!;
    run.mockImplementation(async (executable, args) =>
      args.includes("runtimes")
        ? { exitCode: 0, stdout: JSON.stringify({ runtimes: [] }), stderr: "" }
        : original(executable, args),
    );
    const context = { root: f.source, signal: new AbortController().signal, authorize: () => true };
    const inventory = await ios.inspect(context);
    expect(inventory.requirements).toContainEqual(
      expect.objectContaining({ id: "ios-simulator-runtime", status: "missing" }),
    );
    const targetId = inventory.targets[0]!.id;
    expect(await ios.inspectBuildTarget!({ ...context, targetId })).toMatchObject({
      targetId,
      kind: "ios-xcode-project",
      projectPath: "App.xcodeproj",
      scheme: "App",
      targetSelectionRevision: expect.stringMatching(/^[a-f0-9]{64}$/u),
    });
    expect(launch).not.toHaveBeenCalled();
  });
  it.each([false, true])(
    "passes explicit Expo bundleJavaScript=%s through to Xcode launch",
    async (bundleJavaScript) => {
      const f = await fixture();
      await writeFile(
        path.join(f.source, "package.json"),
        JSON.stringify({ dependencies: { expo: "55.0.0" } }),
      );
      const { ios, launch } = macFixtureDriver(f.root);
      const context = {
        root: f.source,
        signal: new AbortController().signal,
        authorize: () => true,
      };
      const inventory = await ios.inspect(context);
      const onBuildOutput = vi.fn();
      await ios.launch({
        ...context,
        targetId: inventory.targets[0]!.id,
        workspaceId: "w",
        phase: () => {},
        expo: { androidApp: false, bundleJavaScript },
        onBuildOutput,
      });
      expect(launch).toHaveBeenCalledWith(
        expect.objectContaining({ bundleJavaScript, onBuildOutput }),
      );
    },
  );
  it("discovers watch targets only on opt-in and launches the exact owned pair", async () => {
    const f = await fixture();
    const { ios, launch } = macFixtureDriver(f.root, "27.0", true);
    const context = { root: f.source, signal: new AbortController().signal, authorize: () => true };
    expect((await ios.inspect(context)).targets.every((target) => target.platform === "ios")).toBe(
      true,
    );
    const inspected = await ios.inspect({ ...context, includeWatchos: true });
    const watch = inspected.targets.find((target) => target.platform === "watchos")!;
    expect(watch).toMatchObject({ schemes: ["Other"] });
    expect(watch.viewOnly).toBeUndefined();
    expect(watch.label).toContain("watchOS 27.0");
    await ios.launch({
      ...context,
      workspaceId: "workspace",
      targetId: watch.id,
      phase: () => undefined,
    });
    expect(launch).toHaveBeenCalledWith(
      expect.objectContaining({
        simulatorPlatform: "watchos",
        runtime: "com.apple.CoreSimulator.SimRuntime.watchOS-27-0",
        deviceType: expect.stringContaining("Apple-Watch"),
        bundleJavaScript: false,
        companion: expect.objectContaining({
          runtime: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
        }),
      }),
    );
  });
  it("isolates simultaneous screens while reusing the same screen's incremental artifacts", async () => {
    const f = await fixture();
    const { ios, launch } = macFixtureDriver(f.root);
    const context = { root: f.source, signal: new AbortController().signal, authorize: () => true };
    const targetId = (await ios.inspect(context)).targets[0]!.id;
    for (const previewId of ["phone", "computer", "phone"])
      await ios.launch({
        ...context,
        workspaceId: "workspace",
        previewId,
        targetId,
        phase: () => undefined,
      });
    const artifacts = launch.mock.calls.map(
      ([input]) => (input as unknown as { artifactRoot: string }).artifactRoot,
    );
    expect(artifacts[0]).toBe(artifacts[2]);
    expect(artifacts[0]).not.toBe(artifacts[1]);
  });
  it("offers one optional CarPlay entry per scheme and launches it with the car", async () => {
    const f = await fixture();
    const carPlay = { attach: vi.fn(), input: { start: vi.fn() } };
    const { ios, launch } = macFixtureDriver(f.root, "27.0", false, carPlay);
    const context = { root: f.source, signal: new AbortController().signal, authorize: () => true };
    const { targets } = await ios.inspect(context);
    const cars = targets.filter((target) => target.label.includes("/ CarPlay on iPhone"));
    expect(cars).toHaveLength(2);
    expect(cars.every((target) => target.optional)).toBe(true);
    await ios.launch({
      ...context,
      workspaceId: "workspace",
      targetId: cars[0]!.id,
      phase: () => undefined,
    });
    expect(launch).toHaveBeenCalledWith(expect.objectContaining({ carPlay }));
  });
  it("does not claim readiness on non-macOS hosts", async () => {
    const f = await fixture();
    const run = vi.fn();
    const result = await createSystemIosPreviewDriver({
      managedRoot: path.join(f.root, "managed"),
      environment: {},
      platform: "win32",
      inputBridge: { start: vi.fn() },
      run,
    }).inspect({
      root: f.source,
      signal: new AbortController().signal,
      authorize: () => true,
    });
    expect(result.requirements.find((item) => item.id === "host")?.status).toBe("unsupported");
    expect(result.targets).toHaveLength(2);
    expect(run).not.toHaveBeenCalled();
  });

  it("denies cancelled inspection before touching metadata", async () => {
    const controller = new AbortController();
    controller.abort();
    const gateway = { listContainers: vi.fn(), list: vi.fn(), read: vi.fn() };
    const ios = createSystemIosPreviewDriver({
      managedRoot: "C:/Amble/managed",
      environment: {},
      runtime: "com.apple.CoreSimulator.SimRuntime.iOS-27-0",
      deviceType: "com.apple.CoreSimulator.SimDeviceType.iPhone-16",
      platform: "darwin",
      inputBridge: { start: vi.fn() },
      selectionGateway: gateway,
      pathGateway: {
        validateSourceTarget: vi.fn(),
        validateArtifactRoot: vi.fn(),
        resolveArtifactLocation: vi.fn(),
        validateArtifact: vi.fn(),
      },
    });
    await expect(
      ios.inspect({ root: "C:/project", signal: controller.signal, authorize: () => true }),
    ).rejects.toThrow("NATIVE_TARGET_DENIED");
    expect(gateway.listContainers).not.toHaveBeenCalled();
  });

  it("inspects shared schemes and launches the selected opaque destination", async () => {
    const f = await fixture();
    const { ios, launch } = macFixtureDriver(f.root);
    const inspected = await ios.inspect({
      root: f.source,
      signal: new AbortController().signal,
      authorize: () => true,
    });
    expect(inspected.targets).toHaveLength(2);
    const selected = inspected.targets.find((target) => target.schemes[0] === "Other")!;
    await ios.launch({
      root: f.source,
      workspaceId: "workspace-a",
      targetId: selected.id,
      signal: new AbortController().signal,
      authorize: () => true,
      phase: () => undefined,
    });
    expect(launch).toHaveBeenCalledWith(
      expect.objectContaining({ scheme: "Other", runtime: expect.stringContaining("iOS-27") }),
    );
  });

  it("rejects an opaque target when the installed runtime changes", async () => {
    const f = await fixture();
    const first = macFixtureDriver(f.root, "27.0");
    const inspected = await first.ios.inspect({
      root: f.source,
      signal: new AbortController().signal,
      authorize: () => true,
    });
    const targetId = inspected.targets[0]!.id;
    const changed = macFixtureDriver(f.root, "28.0");
    await expect(
      changed.ios.launch({
        root: f.source,
        workspaceId: "workspace-a",
        targetId,
        signal: new AbortController().signal,
        authorize: () => true,
        phase: () => undefined,
      }),
    ).rejects.toThrow("NATIVE_PREVIEW_UNAVAILABLE");
  });
});
