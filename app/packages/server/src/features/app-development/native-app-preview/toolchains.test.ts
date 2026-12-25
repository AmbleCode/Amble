import path from "node:path";
import { expect, test } from "vitest";
import { inspectNativeToolchains } from "./toolchains.js";
import { NativeCommandError } from "./command.js";
import type { NativeCommandResult, NativeHostOperations, NativeProjectStructure } from "./types.js";

function operations(input: {
  platform?: NodeJS.Platform;
  toolchainPaths?: NativeHostOperations["toolchainPaths"];
  files?: string[];
  commands?: Record<string, NativeCommandResult>;
  directories?: Record<string, string[]>;
}): NativeHostOperations {
  const files = new Set((input.files ?? []).map((file) => path.normalize(file)));
  return {
    platform: input.platform ?? "linux",
    toolchainPaths: input.toolchainPaths ?? {},
    exists: async (filePath) => files.has(path.normalize(filePath)),
    listDirectories: async (directory) => input.directories?.[directory] ?? [],
    run: async (executable, args) =>
      Object.entries(input.commands ?? {}).find(
        ([key]) =>
          key.replaceAll("\\", "/") === [executable, ...args].join(" ").replaceAll("\\", "/"),
      )?.[1] ?? {
        exitCode: 1,
        stdout: "",
        stderr: "unavailable",
      },
  };
}

const androidProject: NativeProjectStructure = {
  rootPath: "/project",
  targets: [
    {
      platform: "android",
      kind: "android-gradle",
      projectPath: "android",
      displayName: "Demo",
    },
  ],
};

test("reports a ready Android project with a wrapper, SDK and emulator", async () => {
  const sdk = "/sdk";
  const adb = path.join(sdk, "platform-tools", "adb");
  const emulator = path.join(sdk, "emulator", "emulator");
  const [status] = await inspectNativeToolchains(
    androidProject,
    operations({
      toolchainPaths: { androidSdkRoot: sdk, javaHome: "/java" },
      files: [
        "/project/android/gradlew",
        "/java/bin/java",
        "/java/bin/javac",
        sdk,
        adb,
        emulator,
        path.join(sdk, "platforms/android-36/android.jar"),
        path.join(sdk, "build-tools/36.0.0/aapt"),
        path.join(sdk, "cmdline-tools/19.0/lib/sdkmanager-classpath.jar"),
      ],
      directories: {
        [path.join(sdk, "platforms")]: ["android-36"],
        [path.join(sdk, "build-tools")]: ["36.0.0"],
        [path.join(sdk, "cmdline-tools")]: ["19.0"],
      },
      commands: {
        "/java/bin/java -version": { exitCode: 0, stdout: "", stderr: "openjdk 21" },
        "/java/bin/javac -version": { exitCode: 0, stdout: "javac 21.0.1", stderr: "" },
        [`${adb} version`]: { exitCode: 0, stdout: "Android Debug Bridge 1.0", stderr: "" },
        [`${adb} devices`]: {
          exitCode: 0,
          stdout: "List of devices attached\nemulator-5554\tdevice\n",
          stderr: "",
        },
        [`${emulator} -version`]: { exitCode: 0, stdout: "Android emulator 36", stderr: "" },
        [`${emulator} -list-avds`]: { exitCode: 0, stdout: "Amble_API_36\n", stderr: "" },
      },
    }),
  );

  expect(status).toMatchObject({ platform: "android", status: "ready", actions: [] });
  expect(status?.availableTargets).toEqual([
    "Running Android emulator",
    "Android virtual device: Amble_API_36",
  ]);
});

test("returns an explicit Android setup plan without running project code", async () => {
  const calls: string[] = [];
  const host = operations({});
  const originalRun = host.run;
  host.run = async (executable, args, options) => {
    calls.push([executable, ...args].join(" "));
    return originalRun(executable, args, options);
  };
  const [status] = await inspectNativeToolchains(androidProject, host);

  expect(status?.status).toBe("needs-setup");
  expect(status?.actions.map((action) => action.id)).toEqual([
    "install-java",
    "review-android-license",
    "install-android-sdk",
    "install-android-emulator",
    "create-android-device",
  ]);
  expect(calls).toEqual(["java -version", "javac -version", "adb version", "emulator -version"]);
});

test.each(["NATIVE_COMMAND_FAILED", "NATIVE_COMMAND_TIMEOUT"] as const)(
  "retains the Android setup plan when tool probes throw %s",
  async (code) => {
    const calls: string[] = [];
    const host = operations({});
    host.run = async (executable, args) => {
      calls.push([executable, ...args].join(" "));
      throw new NativeCommandError(code);
    };
    const [status] = await inspectNativeToolchains(androidProject, host);
    expect(status?.status).toBe("needs-setup");
    expect(
      status?.requirements.filter((item) => item.status === "missing").map((item) => item.id),
    ).toEqual([
      "gradle-wrapper",
      "java",
      "java-compiler",
      "android-sdk",
      "android-sdk-components",
      "android-platform-tools",
      "android-emulator",
      "android-target",
    ]);
    expect(status?.actions.map((item) => item.id)).toContain("install-java");
    expect(calls).toEqual(["java -version", "javac -version", "adb version", "emulator -version"]);
  },
);

test.each([
  "NATIVE_COMMAND_CANCELLED",
  "NATIVE_COMMAND_CLEANUP_FAILED",
  "NATIVE_COMMAND_OUTPUT_LIMIT",
  "NATIVE_COMMAND_INVALID",
] as const)("does not turn %s into a missing-tool requirement", async (code) => {
  const host = operations({});
  const error = new NativeCommandError(code);
  host.run = async () => {
    throw error;
  };
  await expect(inspectNativeToolchains(androidProject, host)).rejects.toBe(error);
});

test.each(["devices", "-list-avds"])(
  "retains available Android targets when %s fails",
  async (failedProbe) => {
    const host = operations({});
    host.run = async (executable, args) => {
      if (args[0] === failedProbe) throw new NativeCommandError("NATIVE_COMMAND_FAILED");
      if (args[0] === "devices")
        return {
          exitCode: 0,
          stdout: "List of devices attached\nemulator-5554\tdevice\n",
          stderr: "",
        };
      if (args[0] === "-list-avds") return { exitCode: 0, stdout: "Amble_API_36\n", stderr: "" };
      return { exitCode: 0, stdout: "", stderr: "" };
    };
    const [status] = await inspectNativeToolchains(androidProject, host);
    expect(status?.availableTargets).toEqual([
      failedProbe === "devices"
        ? "Android virtual device: Amble_API_36"
        : "Running Android emulator",
    ]);
    expect(status?.requirements.find((item) => item.id === "android-target")?.status).toBe("ready");
  },
);

test("accepts Amble-managed command-line tools when the SDK has no cmdline-tools slot", async () => {
  const sdk = "/sdk";
  const managed = "/amble/cmdline-tools/12.0";
  const adb = path.join(sdk, "platform-tools", "adb");
  const emulator = path.join(sdk, "emulator", "emulator");
  const [status] = await inspectNativeToolchains(
    androidProject,
    operations({
      toolchainPaths: {
        androidSdkRoot: sdk,
        javaHome: "/java",
        commandLineToolsRoot: managed,
      },
      files: [
        "/project/android/gradlew",
        "/java/bin/java",
        "/java/bin/javac",
        sdk,
        adb,
        emulator,
        path.join(sdk, "platforms/android-36/android.jar"),
        path.join(sdk, "build-tools/36.0.0/aapt"),
        path.join(managed, "lib/sdkmanager-classpath.jar"),
      ],
      directories: {
        [path.join(sdk, "platforms")]: ["android-36"],
        [path.join(sdk, "build-tools")]: ["36.0.0"],
        [path.join(sdk, "cmdline-tools")]: [],
      },
      commands: {
        "/java/bin/java -version": { exitCode: 0, stdout: "", stderr: "openjdk 21" },
        "/java/bin/javac -version": { exitCode: 0, stdout: "javac 21.0.1", stderr: "" },
        [`${adb} version`]: { exitCode: 0, stdout: "Android Debug Bridge 1.0", stderr: "" },
        [`${adb} devices`]: { exitCode: 0, stdout: "List of devices attached\n", stderr: "" },
        [`${emulator} -version`]: { exitCode: 0, stdout: "Android emulator 36", stderr: "" },
        [`${emulator} -list-avds`]: { exitCode: 0, stdout: "", stderr: "" },
      },
    }),
  );
  expect(status?.requirements.find((item) => item.id === "android-sdk-components")).toMatchObject({
    status: "ready",
  });
});

test("does not treat a physical Android device as a simulator preview target", async () => {
  const sdk = "/sdk";
  const adb = path.join(sdk, "platform-tools", "adb");
  const emulator = path.join(sdk, "emulator", "emulator");
  const [status] = await inspectNativeToolchains(
    androidProject,
    operations({
      toolchainPaths: { androidSdkRoot: sdk, javaHome: "/java" },
      files: ["/project/android/gradlew", "/java/bin/java", sdk, adb, emulator],
      commands: {
        "/java/bin/java -version": { exitCode: 0, stdout: "", stderr: "openjdk 21" },
        [`${adb} version`]: { exitCode: 0, stdout: "Android Debug Bridge 1.0", stderr: "" },
        [`${adb} devices`]: {
          exitCode: 0,
          stdout: "List of devices attached\nphysical-device\tdevice\n",
          stderr: "",
        },
        [`${emulator} -version`]: { exitCode: 0, stdout: "Android emulator 36", stderr: "" },
        [`${emulator} -list-avds`]: { exitCode: 0, stdout: "", stderr: "" },
      },
    }),
  );

  expect(status).toMatchObject({
    platform: "android",
    status: "needs-setup",
    availableTargets: [],
  });
  expect(status?.actions.map((action) => action.id)).toContain("create-android-device");
});

test("fails iOS closed on non-Mac hosts", async () => {
  const project: NativeProjectStructure = {
    rootPath: "/project",
    targets: [
      {
        platform: "ios",
        kind: "ios-xcode-project",
        projectPath: "Demo.xcodeproj",
        displayName: "Demo",
      },
    ],
  };
  const [status] = await inspectNativeToolchains(project, operations({ platform: "win32" }));
  expect(status).toEqual({
    platform: "ios",
    status: "unsupported",
    requirements: [
      {
        id: "host",
        label: "Mac host",
        status: "unsupported",
        detail: "Swift/iOS previews require a user-owned Mac running Xcode.",
      },
    ],
    actions: [],
    availableTargets: [],
  });
});

test("recognizes an initialized Xcode installation and available iPhone runtime", async () => {
  const project: NativeProjectStructure = {
    rootPath: "/project",
    targets: [
      {
        platform: "ios",
        kind: "ios-xcode-workspace",
        projectPath: "Demo.xcworkspace",
        displayName: "Demo",
      },
    ],
  };
  const [status] = await inspectNativeToolchains(
    project,
    operations({
      platform: "darwin",
      commands: {
        "xcodebuild -version": { exitCode: 0, stdout: "Xcode 26.4", stderr: "" },
        "xcodebuild -checkFirstLaunchStatus": { exitCode: 0, stdout: "", stderr: "" },
        "xcrun --find simctl": { exitCode: 0, stdout: "/Applications/Xcode/simctl", stderr: "" },
        "xcrun simctl list devices available --json": {
          exitCode: 0,
          stdout: JSON.stringify({
            devices: {
              "com.apple.CoreSimulator.SimRuntime.iOS": [
                { name: "iPhone 17 Pro", isAvailable: true },
                { name: "Apple TV", isAvailable: true },
              ],
            },
          }),
          stderr: "",
        },
      },
    }),
  );

  expect(status).toMatchObject({
    platform: "ios",
    status: "ready",
    actions: [],
    availableTargets: ["iPhone 17 Pro"],
  });
});

test("counts an installed iPhone runtime when no simulator device exists yet", async () => {
  const phone = "com.apple.CoreSimulator.SimDeviceType.iPhone-17";
  const json = (value: unknown) => ({ exitCode: 0, stdout: JSON.stringify(value), stderr: "" });
  const [status] = await inspectNativeToolchains(
    {
      rootPath: "/project",
      targets: [
        {
          platform: "ios",
          kind: "ios-xcode-project",
          projectPath: "ios/A.xcodeproj",
          displayName: "A",
        },
      ],
    },
    operations({
      platform: "darwin",
      commands: {
        "xcodebuild -version": { exitCode: 0, stdout: "Xcode 27.2", stderr: "" },
        "xcodebuild -checkFirstLaunchStatus": { exitCode: 0, stdout: "", stderr: "" },
        "xcrun --find simctl": { exitCode: 0, stdout: "/Applications/Xcode/simctl", stderr: "" },
        "xcrun simctl list devices available --json": json({ devices: {} }),
        "xcrun simctl list runtimes --json": json({
          runtimes: [
            {
              identifier: "com.apple.CoreSimulator.SimRuntime.iOS-26-5",
              version: "26.5",
              isAvailable: true,
              supportedDeviceTypes: [{ identifier: phone }],
            },
          ],
        }),
        "xcrun simctl list devicetypes --json": json({
          devicetypes: [{ identifier: phone, name: "iPhone 17" }],
        }),
      },
    }),
  );
  expect(status).toMatchObject({
    platform: "ios",
    status: "ready",
    actions: [],
    availableTargets: [],
  });
});

test("does not expose arbitrary successful tool output in diagnostics", async () => {
  const [status] = await inspectNativeToolchains(
    androidProject,
    operations({
      commands: {
        "java -version": {
          exitCode: 0,
          stdout: "SECRET_VALUE /Users/private/project/source",
          stderr: "",
        },
        "emulator -version": { exitCode: 0, stdout: "emulator", stderr: "" },
        "emulator -list-avds": {
          exitCode: 0,
          stdout: "../../private\ninvalid\u001b[31m\nAmble_safe",
          stderr: "",
        },
      },
    }),
  );
  expect(JSON.stringify(status)).not.toMatch(/SECRET_VALUE|Users|private|31m/);
  expect(status?.availableTargets).toEqual(["Android virtual device: Amble_safe"]);
  expect(status?.requirements.find((item) => item.id === "android-sdk-components")?.status).toBe(
    "missing",
  );
});

test("requires explicit iOS availability and first-launch completion", async () => {
  const [status] = await inspectNativeToolchains(
    {
      rootPath: "/project",
      targets: [
        {
          platform: "ios",
          kind: "ios-xcode-project",
          projectPath: "Demo.xcodeproj",
          displayName: "Demo",
        },
      ],
    },
    operations({
      platform: "darwin",
      commands: {
        "xcodebuild -version": { exitCode: 0, stdout: "Xcode 27.0", stderr: "" },
        "xcrun --find simctl": { exitCode: 0, stdout: "/private/simctl", stderr: "" },
        "xcrun simctl list devices available --json": {
          exitCode: 0,
          stdout: JSON.stringify({ devices: { runtime: [{ name: "iPhone 17" }] } }),
          stderr: "",
        },
      },
    }),
  );
  expect(status?.status).toBe("needs-setup");
  expect(status?.availableTargets).toEqual([]);
  expect(status?.actions.map((action) => action.id)).toContain("finish-xcode-setup");
  expect(JSON.stringify(status)).not.toContain("/private");
});
