import { mkdir, realpath, rm, symlink, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import {
  createExpoProjectControl,
  createExpoProjectPreparation,
  inspectExpoProject,
} from "./expo-project.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";
const roots: string[] = [];
afterEach(async () => Promise.all(roots.splice(0).map((root) => removeTempDir(root))));
async function fixture() {
  const root = await realpath(await createTempDir("amble-expo-", { cleanup: "manual" }));
  roots.push(root);
  await writeFile(
    path.join(root, "package.json"),
    JSON.stringify({ dependencies: { expo: "~55.0.0" } }),
  );
  const cli = path.join(root, "node_modules", "expo", "bin", "cli");
  await mkdir(path.dirname(cli), { recursive: true });
  await writeFile(cli, "// installed CLI");
  await writeFile(path.join(root, "node_modules", "expo", "package.json"), "{}");
  return { root, cli, signal: new AbortController().signal, authorize: () => true };
}
test("passively discovers an unprepared Expo project without running config or scripts", async () => {
  const input = await fixture();
  await writeFile(path.join(input.root, "app.config.js"), "throw new Error('must not execute')");
  expect(await inspectExpoProject(input, "darwin")).toEqual({
    kind: "expo",
    cliReady: true,
    platforms: [
      { platform: "ios", status: "missing" },
      { platform: "android", status: "missing" },
    ],
  });
  expect((await inspectExpoProject(input, "win32"))?.platforms[0].status).toBe("unsupported");
});
test("explicit setup uses the installed CLI, scoped cwd, dependency installation and no clean or npx", async () => {
  const input = await fixture();
  const run = vi.fn(async (_executable: string, args: readonly string[]) => {
    await mkdir(path.join(input.root, args.at(-1)!));
    await mkdir(path.join(input.root, "ios", "Demo.xcodeproj"));
    await writeFile(path.join(input.root, "ios", "Demo.xcodeproj", "project.pbxproj"), "project");
    return { exitCode: 0, stdout: "private project output", stderr: "" };
  });
  const owner = createExpoProjectPreparation({
    environment: { PATH: "/usr/bin", SECRET: "never forward" },
    platform: "darwin",
    run,
  });
  await owner.prepare({ ...input, platform: "ios" });
  expect(run).toHaveBeenCalledWith(
    process.execPath,
    [input.cli, "prebuild", "--platform", "ios"],
    expect.objectContaining({
      cwd: input.root,
      env: { PATH: "/usr/bin", CI: "1", EXPO_NO_TELEMETRY: "1", ELECTRON_RUN_AS_NODE: "1" },
    }),
  );
  await expect(owner.prepare({ ...input, platform: "ios" })).rejects.toThrow("EXPO_SETUP_EXISTS");
  expect(run).toHaveBeenCalledOnce();
});
test("denies existing native folders, dangling links and external CLI paths", async () => {
  const input = await fixture();
  const run = vi.fn();
  const owner = createExpoProjectPreparation({ environment: {}, platform: "darwin", run });
  await mkdir(path.join(input.root, "android"));
  await writeFile(path.join(input.root, "android", "keep"), "owner edits");
  await expect(owner.prepare({ ...input, platform: "android" })).rejects.toThrow(
    "EXPO_SETUP_EXISTS",
  );
  expect(await readFile(path.join(input.root, "android", "keep"), "utf8")).toBe("owner edits");
  await symlink(path.join(input.root, "missing"), path.join(input.root, "ios"));
  await expect(owner.prepare({ ...input, platform: "ios" })).rejects.toThrow("EXPO_SETUP_EXISTS");
  await rm(path.join(input.root, "ios"));
  await rm(input.cli);
  await symlink("/bin/sh", input.cli);
  await expect(owner.prepare({ ...input, platform: "ios" })).rejects.toThrow(
    "EXPO_SETUP_UNAVAILABLE",
  );
  expect(run).not.toHaveBeenCalled();
});
test("workspace revocation and missing local dependencies deny execution", async () => {
  const input = await fixture();
  const run = vi.fn();
  const owner = createExpoProjectPreparation({ environment: {}, platform: "darwin", run });
  await expect(
    owner.prepare({ ...input, authorize: () => false, platform: "ios" }),
  ).rejects.toThrow("NATIVE_TARGET_DENIED");
  await rm(input.cli);
  await expect(owner.prepare({ ...input, platform: "ios" })).rejects.toThrow(
    "EXPO_SETUP_UNAVAILABLE",
  );
  expect(run).not.toHaveBeenCalled();
});
test("one root cannot be prepared concurrently from different sessions", async () => {
  const input = await fixture();
  let release!: () => void;
  const run = vi.fn(async () => {
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    await mkdir(path.join(input.root, "ios", "Demo.xcodeproj"), { recursive: true });
    await writeFile(path.join(input.root, "ios", "Demo.xcodeproj", "project.pbxproj"), "project");
    return { exitCode: 0, stdout: "", stderr: "" };
  });
  const owner = createExpoProjectPreparation({ environment: {}, platform: "darwin", run });
  const pending = owner.prepare({ ...input, platform: "ios" });
  await vi.waitFor(() => expect(run).toHaveBeenCalledOnce());
  await expect(owner.prepare({ ...input, platform: "android" })).rejects.toThrow(
    "EXPO_SETUP_UNAVAILABLE",
  );
  release();
  await pending;
});
test("cancellation waits for owned process cleanup and never reports source output", async () => {
  const input = await fixture();
  const run = vi.fn(
    async (_exe: string, _args: readonly string[], options: { signal: AbortSignal }) => {
      await new Promise<void>((resolve) =>
        options.signal.addEventListener("abort", resolve, { once: true }),
      );
      throw new Error("/private/project/secret-config.js");
    },
  );
  const owner = createExpoProjectPreparation({ environment: {}, platform: "darwin", run });
  const control = createExpoProjectControl({ ...input, prepare: owner.prepare });
  expect(await control.request({ kind: "project-prepare", platform: "ios" })).toMatchObject({
    ok: true,
    projectPreparation: { phase: "preparing" },
  });
  await vi.waitFor(() => expect(run).toHaveBeenCalledOnce());
  expect(await control.request({ kind: "project-prepare", platform: "android" })).toEqual({
    ok: false,
    code: "NATIVE_PREVIEW_BUSY",
  });
  expect(await control.request({ kind: "project-cancel" })).toEqual({
    ok: true,
    projectPreparation: { platform: "ios", phase: "cancelled", code: "EXPO_SETUP_CANCELLED" },
  });
  await control.dispose();
});
test("session disposal aborts preparation and awaits cleanup", async () => {
  const input = await fixture();
  let cleaned = false;
  const prepare = vi.fn(async ({ signal }: { signal: AbortSignal }) => {
    await new Promise<void>((resolve) => signal.addEventListener("abort", resolve, { once: true }));
    cleaned = true;
    throw new Error("EXPO_SETUP_CANCELLED");
  });
  const control = createExpoProjectControl({ ...input, prepare });
  await control.request({ kind: "project-prepare", platform: "ios" });
  await vi.waitFor(() => expect(prepare).toHaveBeenCalledOnce());
  await control.dispose();
  expect(cleaned).toBe(true);
  expect(await control.request({ kind: "project-prepare", platform: "ios" })).toEqual({
    ok: false,
    code: "NATIVE_TARGET_DENIED",
  });
  expect(prepare).toHaveBeenCalledOnce();
});

test("a successful CLI exit without a generated native project is a failed setup", async () => {
  const input = await fixture();
  const run = vi.fn(async () => {
    await mkdir(path.join(input.root, "ios"));
    return { exitCode: 0, stdout: "", stderr: "" };
  });
  const owner = createExpoProjectPreparation({ environment: {}, platform: "darwin", run });
  await expect(owner.prepare({ ...input, platform: "ios" })).rejects.toThrow("EXPO_SETUP_FAILED");
});
