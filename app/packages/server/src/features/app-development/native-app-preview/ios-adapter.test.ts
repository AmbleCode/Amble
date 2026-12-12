import { expect, test } from "vitest";
import {
  createIosPreviewAdapter,
  type IosPreviewPathGateway,
  type IosPreviewProcessOwner,
  type IosSimulatorOwner,
} from "./ios-adapter.js";
import type { NativeCommandResult } from "./types.js";

const ok = (): NativeCommandResult => ({ exitCode: 0, stdout: "", stderr: "" });
const target = {
  platform: "ios" as const,
  kind: "ios-xcode-workspace" as const,
  projectPath: "ios/Demo.xcworkspace",
  displayName: "Demo",
};
const settings = JSON.stringify([
  {
    action: "build",
    buildSettings: {
      TARGET_BUILD_DIR: "/artifacts/demo/Build/Products/Debug-iphonesimulator",
      FULL_PRODUCT_NAME: "Demo.app",
      PRODUCT_BUNDLE_IDENTIFIER: "com.example.demo",
      PRODUCT_TYPE: "com.apple.product-type.application",
      WRAPPER_EXTENSION: "app",
    },
  },
]);
type Request = Parameters<ReturnType<typeof createIosPreviewAdapter>["start"]>[0];
const request = (overrides: Partial<Request> = {}): Request => ({
  projectRoot: "/source/demo",
  target,
  scheme: "Demo",
  simulatorId: "12345678-1234-4123-8123-123456789abc",
  artifactRoot: "/artifacts/demo",
  ...overrides,
});

test("uses the exact Watch destination and selects the Watch artifact among companion settings", async () => {
  const log: string[] = [];
  const fake = fakes(log);
  const original = fake.owner.run;
  fake.owner.run = async (executable, args, options) => {
    const result = await original(executable, args, options);
    if (!args.includes("-showBuildSettings")) return result;
    const phone = JSON.parse(settings)[0];
    return {
      ...result,
      stdout: JSON.stringify([
        phone,
        {
          buildSettings: {
            ...phone.buildSettings,
            PLATFORM_NAME: "watchsimulator",
            FULL_PRODUCT_NAME: "Watch.app",
            PRODUCT_BUNDLE_IDENTIFIER: "com.example.demo.watch",
          },
        },
      ]),
    };
  };
  const preview = await createIosPreviewAdapter(fake.owner, fake.simulator, fake.paths, {
    platform: "darwin",
  }).start(request({ simulatorPlatform: "watchos" }));
  expect(preview.bundleId).toBe("com.example.demo.watch");
  for (const command of log.filter((entry) => entry.startsWith("xcodebuild"))) {
    expect(command).toContain("-sdk watchsimulator");
    expect(command).toContain(`-destination platform=watchOS Simulator,id=${preview.simulatorId}`);
    expect(command).toContain("-configuration Debug");
    expect(command).toContain("CODE_SIGNING_ALLOWED=NO");
  }
  expect(log.some((entry) => entry.startsWith("install:") && entry.endsWith("Watch.app"))).toBe(
    true,
  );
  await preview.stop();
});
test("accepts an Xcode scheme name with parentheses and refuses shell-like punctuation", async () => {
  const log: string[] = [];
  const fake = fakes(log);
  const adapter = createIosPreviewAdapter(fake.owner, fake.simulator, fake.paths, {
    platform: "darwin",
  });
  const preview = await adapter.start(request({ scheme: "CaseStudies (SwiftUI)" }));
  await preview.stop();
  await expect(adapter.start(request({ scheme: "App; rm -rf /" }))).rejects.toThrow();
  await expect(adapter.start(request({ scheme: "App$(id)" }))).rejects.toThrow();
});
test("refuses a watch-only app without WKWatchOnly before acquiring a simulator", async () => {
  const log: string[] = [];
  const fake = fakes(log);
  const run = fake.owner.run;
  fake.owner.run = async (executable, args, options) => {
    if (executable === "plutil") {
      log.push("plutil:missing");
      return { exitCode: 1, stdout: "", stderr: "key not found" };
    }
    const result = await run(executable, args, options);
    if (!args.includes("-showBuildSettings")) return result;
    const phone = JSON.parse(settings)[0];
    return {
      ...result,
      stdout: JSON.stringify([
        phone,
        {
          buildSettings: {
            ...phone.buildSettings,
            PLATFORM_NAME: "watchsimulator",
            FULL_PRODUCT_NAME: "Watch.app",
            PRODUCT_BUNDLE_IDENTIFIER: "com.example.demo.watch",
          },
        },
      ]),
    };
  };
  const error = await createIosPreviewAdapter(fake.owner, fake.simulator, fake.paths, {
    platform: "darwin",
  })
    .start(request({ simulatorPlatform: "watchos" }))
    .catch((value: unknown) => value);
  expect(error).toMatchObject({ code: "NATIVE_IOS_WATCH_ONLY_REQUIRED" });
  expect(String(error)).toContain("WKWatchOnly");
  expect(log).toContain("plutil:missing");
  expect(log.some((entry) => entry.startsWith("acquire:"))).toBe(false);
});

test("cannot treat an iPhone artifact as a Watch app", async () => {
  const log: string[] = [];
  const fake = fakes(log);
  await expect(
    createIosPreviewAdapter(fake.owner, fake.simulator, fake.paths, { platform: "darwin" }).start(
      request({ simulatorPlatform: "watchos" }),
    ),
  ).rejects.toThrow("NATIVE_IOS_TARGET_INVALID");
  expect(log.some((entry) => entry.startsWith("install:"))).toBe(false);
});

test("Expo simulator builds embed JavaScript using Release while preserving signing and target bounds", async () => {
  const log: string[] = [];
  const fake = fakes(log);
  const preview = await createIosPreviewAdapter(fake.owner, fake.simulator, fake.paths, {
    platform: "darwin",
  }).start(request({ bundleJavaScript: true }));
  for (const command of log.filter((entry) => entry.startsWith("xcodebuild"))) {
    expect(command).toContain("-configuration Release");
    expect(command).toContain("-sdk iphonesimulator");
    expect(command).toContain("CODE_SIGNING_ALLOWED=NO");
  }
  await preview.stop();
});

function fakes(
  log: string[],
  result = ok(),
  leaseId = "12345678-1234-4123-8123-123456789abc",
): { owner: IosPreviewProcessOwner; simulator: IosSimulatorOwner; paths: IosPreviewPathGateway } {
  const owner: IosPreviewProcessOwner = {
    async run(executable, args) {
      log.push([executable, ...args].join(" "));
      if (executable === "plutil") return { ...ok(), stdout: "true\n" };
      return executable === "xcodebuild"
        ? { ...result, stdout: result.exitCode === 0 ? settings : result.stdout }
        : ok();
    },
    async start(executable, args) {
      log.push([executable, ...args].join(" "));
      return {
        wait: async () => result,
        terminate: async () => {
          log.push("terminate-build");
        },
      };
    },
  };
  const simulator: IosSimulatorOwner = {
    async acquire(id) {
      log.push(`acquire:${id}`);
      return {
        simulatorId: leaseId,
        install: async (app) => {
          log.push(`install:${app}`);
          return ok();
        },
        launch: async (bundle) => {
          log.push(`launch:${bundle}`);
          return ok();
        },
        terminate: async (bundle) => {
          log.push(`terminate:${bundle}`);
          return ok();
        },
        release: async () => {
          log.push("release");
        },
      };
    },
  };
  return {
    owner,
    simulator,
    paths: {
      validateSourceTarget: async () => undefined,
      validateArtifactRoot: async () => undefined,
      resolveArtifactLocation: async (_root, appPath) => appPath,
      validateArtifact: async () => undefined,
    },
  };
}

test("queries settings, builds with explicit destination and launches derived app", async () => {
  const log: string[] = [];
  const fake = fakes(log);
  const session = await createIosPreviewAdapter(fake.owner, fake.simulator, fake.paths, {
    platform: "darwin",
  }).start(request());
  expect(log[0]).toContain(
    "-destination platform=iOS Simulator,id=12345678-1234-4123-8123-123456789abc",
  );
  expect(log[0]).toContain("-showBuildSettings -json");
  expect(log[1]).toContain(
    "-destination platform=iOS Simulator,id=12345678-1234-4123-8123-123456789abc",
  );
  expect(log[1]).toContain("build");
  expect(log[1]).not.toContain("showBuildSettings");
  expect(log.some((entry) => entry.startsWith("install:") && entry.endsWith("Demo.app"))).toBe(
    true,
  );
  await session.stop();
  expect(log).toContain("terminate:com.example.demo");
  expect(log.filter((x) => x === "release")).toHaveLength(1);
});

test("fails closed on non-Mac before calling any operation", async () => {
  const log: string[] = [];
  const fake = fakes(log);
  await expect(
    createIosPreviewAdapter(fake.owner, fake.simulator, fake.paths, { platform: "win32" }).start(
      request(),
    ),
  ).rejects.toMatchObject({ code: "NATIVE_IOS_UNSUPPORTED_HOST" });
  expect(log).toEqual([]);
});

test("resolves Xcode output aliases through the gateway and denies escaped resolutions before building", async () => {
  const log: string[] = [];
  const fake = fakes(log);
  fake.owner.run = async () => ({
    ...ok(),
    stdout: settings.replace("/artifacts/demo", "/alias/demo"),
  });
  fake.paths.resolveArtifactLocation = async (root, output) => {
    expect(root).toBe("/artifacts/demo");
    expect(output).toContain("alias");
    return "/artifacts/demo/Build/Products/Debug-iphonesimulator/Demo.app";
  };
  const session = await createIosPreviewAdapter(fake.owner, fake.simulator, fake.paths, {
    platform: "darwin",
  }).start(request());
  await session.stop();
  log.length = 0;
  fake.paths.resolveArtifactLocation = async () => "/outside/Demo.app";
  await expect(
    createIosPreviewAdapter(fake.owner, fake.simulator, fake.paths, { platform: "darwin" }).start(
      request(),
    ),
  ).rejects.toMatchObject({ code: "NATIVE_IOS_TARGET_INVALID" });
  expect(log).toEqual([]);
});

test("rejects source-contained artifact roots and simulator substitution", async () => {
  const log: string[] = [];
  const fake = fakes(log, ok(), "87654321-4321-4123-8123-abcdefabcdef");
  await expect(
    createIosPreviewAdapter(fake.owner, fake.simulator, fake.paths, { platform: "darwin" }).start(
      request({ artifactRoot: "/source/demo/.artifacts" }),
    ),
  ).rejects.toMatchObject({ code: "NATIVE_IOS_TARGET_INVALID" });
  await expect(
    createIosPreviewAdapter(fake.owner, fake.simulator, fake.paths, { platform: "darwin" }).start(
      request(),
    ),
  ).rejects.toMatchObject({ code: "NATIVE_IOS_TARGET_INVALID" });
});

test("sanitizes command failure output", async () => {
  const log: string[] = [];
  const fake = fakes(log, { exitCode: 65, stdout: "SECRET SOURCE", stderr: "SECRET TOKEN" });
  const error = await createIosPreviewAdapter(fake.owner, fake.simulator, fake.paths, {
    platform: "darwin",
  })
    .start(request())
    .catch((value: unknown) => value);
  expect(error).toMatchObject({ code: "NATIVE_IOS_BUILD_FAILED" });
  expect(String(error)).not.toContain("SECRET");
});

test.each([
  ["install", "NATIVE_IOS_INSTALL_FAILED"],
  ["launch", "NATIVE_IOS_LAUNCH_FAILED"],
] as const)(
  "reports thrown %s failures with the correct safe diagnostic and releases the lease",
  async (operation, code) => {
    const log: string[] = [];
    const fake = fakes(log);
    const acquire = fake.simulator.acquire;
    fake.simulator.acquire = async (...args) => {
      const lease = await acquire(...args);
      lease[operation] = async () => {
        throw new Error("SECRET simulator output");
      };
      return lease;
    };
    const error = await createIosPreviewAdapter(fake.owner, fake.simulator, fake.paths, {
      platform: "darwin",
    })
      .start(request())
      .catch((value: unknown) => value);
    expect(error).toMatchObject({ code });
    expect(String(error)).not.toContain("SECRET");
    expect(log).toContain("release");
    expect(log.at(-1)).toBe("terminate-build");
  },
);

test("defers symlink denial to the filesystem gateway before execution", async () => {
  const log: string[] = [];
  const fake = fakes(log);
  fake.paths.validateSourceTarget = async () => {
    throw new Error("symlink escape denied");
  };
  await expect(
    createIosPreviewAdapter(fake.owner, fake.simulator, fake.paths, { platform: "darwin" }).start(
      request(),
    ),
  ).rejects.toMatchObject({ code: "NATIVE_IOS_TARGET_INVALID" });
  expect(log).toEqual([]);
});

test("does no operation when already aborted", async () => {
  const log: string[] = [];
  const fake = fakes(log);
  const controller = new AbortController();
  controller.abort();
  await expect(
    createIosPreviewAdapter(fake.owner, fake.simulator, fake.paths, { platform: "darwin" }).start(
      request({ signal: controller.signal }),
    ),
  ).rejects.toMatchObject({ code: "NATIVE_IOS_CANCELED" });
  expect(log).toEqual([]);
});

test("cancels during build and terminates the owned process", async () => {
  const log: string[] = [];
  const fake = fakes(log);
  const controller = new AbortController();
  const start = fake.owner.start;
  fake.owner.start = async (...args) => {
    const process = await start(...args);
    controller.abort();
    return process;
  };
  await expect(
    createIosPreviewAdapter(fake.owner, fake.simulator, fake.paths, { platform: "darwin" }).start(
      request({ signal: controller.signal }),
    ),
  ).rejects.toMatchObject({ code: "NATIVE_IOS_CANCELED" });
  expect(log).toContain("terminate-build");
});

test("cancels during install and releases the exact simulator lease", async () => {
  const log: string[] = [];
  const fake = fakes(log);
  const controller = new AbortController();
  const acquire = fake.simulator.acquire;
  fake.simulator.acquire = async (...args) => {
    const lease = await acquire(...args);
    const install = lease.install;
    lease.install = async (...installArgs) => {
      const result = await install(...installArgs);
      controller.abort();
      return result;
    };
    return lease;
  };
  await expect(
    createIosPreviewAdapter(fake.owner, fake.simulator, fake.paths, { platform: "darwin" }).start(
      request({ signal: controller.signal }),
    ),
  ).rejects.toMatchObject({ code: "NATIVE_IOS_CANCELED" });
  expect(log).toContain("release");
});

test("cancels after launch and terminates before releasing", async () => {
  const log: string[] = [];
  const fake = fakes(log);
  const controller = new AbortController();
  const acquire = fake.simulator.acquire;
  fake.simulator.acquire = async (...args) => {
    const lease = await acquire(...args);
    const launch = lease.launch;
    lease.launch = async (...launchArgs) => {
      const result = await launch(...launchArgs);
      controller.abort();
      return result;
    };
    return lease;
  };
  await expect(
    createIosPreviewAdapter(fake.owner, fake.simulator, fake.paths, { platform: "darwin" }).start(
      request({ signal: controller.signal }),
    ),
  ).rejects.toMatchObject({ code: "NATIVE_IOS_CANCELED" });
  expect(log).toContain("terminate:com.example.demo");
  expect(log).toContain("release");
});

test("reports cleanup failure without marking the session stopped", async () => {
  const log: string[] = [];
  const fake = fakes(log);
  const acquire = fake.simulator.acquire;
  fake.simulator.acquire = async (...args) => {
    const lease = await acquire(...args);
    lease.terminate = async () => ({ exitCode: 1, stdout: "", stderr: "" });
    return lease;
  };
  const session = await createIosPreviewAdapter(fake.owner, fake.simulator, fake.paths, {
    platform: "darwin",
  }).start(request());
  await expect(session.stop()).rejects.toMatchObject({ code: "NATIVE_IOS_CLEANUP_FAILED" });
});

test("revokes a returned live session and coalesces concurrent stop calls", async () => {
  const log: string[] = [];
  const fake = fakes(log);
  const controller = new AbortController();
  const session = await createIosPreviewAdapter(fake.owner, fake.simulator, fake.paths, {
    platform: "darwin",
  }).start(request({ signal: controller.signal }));
  controller.abort();
  await Promise.all([session.stop(), session.stop()]);
  expect(log.filter((entry) => entry === "release")).toHaveLength(1);
  expect(log.filter((entry) => entry === "terminate:com.example.demo")).toHaveLength(1);
});

test("retains a failed release for retry without terminating an app twice", async () => {
  const log: string[] = [];
  const fake = fakes(log);
  const acquire = fake.simulator.acquire;
  let releases = 0;
  fake.simulator.acquire = async (...args) => {
    const lease = await acquire(...args);
    lease.release = async () => {
      releases += 1;
      if (releases === 1) throw new Error("private cleanup detail");
    };
    return lease;
  };
  const adapter = createIosPreviewAdapter(fake.owner, fake.simulator, fake.paths, {
    platform: "darwin",
  });
  const session = await adapter.start(request());
  await expect(session.stop()).rejects.toMatchObject({ code: "NATIVE_IOS_CLEANUP_FAILED" });
  await Promise.all([session.stop(), session.stop()]);
  expect(releases).toBe(2);
  expect(log.filter((entry) => entry === "terminate:com.example.demo")).toHaveLength(1);
});
