import { expect, test, vi } from "vitest";
import { launchSystemAndroidPreview } from "./android-runtime.js";

function input(overrides: Partial<Parameters<typeof launchSystemAndroidPreview>[0]> = {}) {
  return {
    projectRoot: "C:\\Amble\\project",
    projectPath: "C:\\Amble\\project",
    modulePath: "C:\\Amble\\project\\app",
    variant: "debug",
    sdkRoot: "C:\\Android\\sdk",
    buildToolsVersion: "35.0.0",
    avdHome: "C:\\Amble\\avd",
    avdName: "AmblePreview",
    emulatorPort: 5580,
    env: { PATH: "C:\\Android\\sdk\\platform-tools" },
    signal: new AbortController().signal,
    authorize: () => true,
    ...overrides,
  };
}

test("denies unauthorized native selection before constructing host operations", async () => {
  const authorize = vi.fn(() => false);
  await expect(launchSystemAndroidPreview(input({ authorize }))).rejects.toThrow(
    "NATIVE_TARGET_DENIED",
  );
  expect(authorize).toHaveBeenCalledTimes(1);
});

test("denies an already-aborted selection before constructing host operations", async () => {
  const controller = new AbortController();
  controller.abort();
  await expect(launchSystemAndroidPreview(input({ signal: controller.signal }))).rejects.toThrow(
    "NATIVE_TARGET_DENIED",
  );
});

test("rejects unpinned or malformed build-tools versions before target acquisition", async () => {
  for (const buildToolsVersion of ["latest", "35.0", "35.0.0; rm -rf /", "35.0.0-beta"]) {
    await expect(launchSystemAndroidPreview(input({ buildToolsVersion }))).rejects.toThrow(
      "NATIVE_TARGET_DENIED",
    );
  }
});
