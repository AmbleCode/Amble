import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { expect, test, vi } from "vitest";
import { createSystemNativeBuildReadinessInspectors } from "./system.js";
import { context } from "./test-fixtures.js";
import { readinessRequirement } from "./checks.js";
import { NativeCommandError } from "../../app-development/native-app-preview/index.js";

test("real project dependency metadata and Pods locks distinguish installed/missing/stale without execution", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-readiness-"));
  try {
    await mkdir(path.join(root, "node_modules/example"), { recursive: true });
    await writeFile(
      path.join(root, "package.json"),
      JSON.stringify({ dependencies: { example: "^1.0.0" } }),
    );
    await writeFile(
      path.join(root, "node_modules/example/package.json"),
      JSON.stringify({ name: "example", version: "1.2.0" }),
    );
    await mkdir(path.join(root, "ios/Pods/Pods.xcodeproj"), { recursive: true });
    await writeFile(path.join(root, "ios/Podfile"), "platform :ios, '16.0'\n");
    for (const file of ["Podfile.lock", "Pods/Manifest.lock"])
      await writeFile(path.join(root, "ios", file), "PODS:\n  - Example (1.0)\n");
    await writeFile(path.join(root, "ios/Pods/Pods.xcodeproj/project.pbxproj"), "{}\n");
    const run = vi.fn();
    const ports = createSystemNativeBuildReadinessInspectors({
      environment: {},
      platform: "darwin",
      run,
    });
    const ctx = context(root);
    ctx.selection.framework = "expo";
    const ready = await ports.inspectProject(ctx);
    expect(ready).toContainEqual(
      expect.objectContaining({ id: "project-dependencies", status: "ready" }),
    );
    expect(ready).toContainEqual(expect.objectContaining({ id: "cocoapods", status: "ready" }));
    await writeFile(path.join(root, "ios/Pods/Manifest.lock"), "OLD LOCK\n");
    await rm(path.join(root, "node_modules/example/package.json"));
    const missing = await ports.inspectProject(ctx);
    expect(missing).toContainEqual(
      expect.objectContaining({ id: "project-dependencies", status: "missing" }),
    );
    expect(missing).toContainEqual(expect.objectContaining({ id: "cocoapods", status: "missing" }));
    expect(run).not.toHaveBeenCalled();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("dynamic/excluded configuration is unknown and never evaluated", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-readiness-config-"));
  try {
    await writeFile(path.join(root, "package.json"), "{}");
    await writeFile(path.join(root, "app.config.js"), "throw new Error('DO NOT EVALUATE')");
    const run = vi.fn();
    const ports = createSystemNativeBuildReadinessInspectors({ environment: {}, run });
    const ctx = context(root);
    ctx.selection.framework = "expo";
    expect(await ports.inspectProject(ctx)).toContainEqual(
      expect.objectContaining({ id: "configuration", status: "unknown" }),
    );
    expect(run).not.toHaveBeenCalled();
    const excluded = createSystemNativeBuildReadinessInspectors({
      environment: {},
      readProjectFile: async () => ({ kind: "excluded" }),
    });
    expect(await excluded.inspectProject(ctx)).toContainEqual(
      expect.objectContaining({ id: "project-dependencies", status: "unknown" }),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
test("host probe timeout stays unknown and exact runtime does not borrow another runtime", async () => {
  const ctx = context();
  ctx.selection.runtimeId = "selected-runtime";
  ctx.selection.deviceTypeId = "selected-device";
  const run = vi.fn(async (_command: string, args: readonly string[]) => {
    if (args.includes("-version")) throw new NativeCommandError("NATIVE_COMMAND_TIMEOUT");
    return {
      exitCode: 0,
      stdout: JSON.stringify({ runtimes: [{ identifier: "other-runtime", isAvailable: true }] }),
      stderr: "",
    };
  });
  const ports = createSystemNativeBuildReadinessInspectors({
    environment: {},
    platform: "darwin",
    run,
  });
  const rows = await ports.inspectNative(ctx);
  expect(rows).toContainEqual(expect.objectContaining({ id: "xcode", status: "unknown" }));
  expect(rows).toContainEqual(
    expect.objectContaining({ id: "simulator-runtime", status: "missing" }),
  );
});
test("ordinary local storage uses real capacity and configured policy is composed without developer constants", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-readiness-storage-"));
  try {
    const ctx = context(root);
    const ordinary = createSystemNativeBuildReadinessInspectors({
      environment: {},
      localStorageRoots: async () => [root],
    });
    expect(await ordinary.inspectStorage(ctx)).toContainEqual(
      expect.objectContaining({ id: "storage", status: "ready" }),
    );
    const unavailable = createSystemNativeBuildReadinessInspectors({
      environment: {},
      storage: {
        inspect: async () => [readinessRequirement("storage", "missing", "check-build-storage")],
      },
    });
    expect(await unavailable.inspectStorage(ctx)).toContainEqual(
      expect.objectContaining({ id: "storage", status: "missing" }),
    );
    const unconfigured = createSystemNativeBuildReadinessInspectors({ environment: {} });
    expect(await unconfigured.inspectStorage(ctx)).toContainEqual(
      expect.objectContaining({ id: "storage", status: "unknown" }),
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
