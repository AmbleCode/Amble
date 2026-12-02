import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import type { NativeHostOperations } from "@getpaseo/server/native-app-preview";
import { collectNativeStatus } from "./native-status.js";

const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { force: true, recursive: true })));
});

test("composes native discovery with host readiness without evaluating project code", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-native-status-"));
  roots.push(root);
  await mkdir(path.join(root, "android"));
  await writeFile(path.join(root, "android", "settings.gradle"), "do not execute\n");

  const commands: string[] = [];
  const operations: NativeHostOperations = {
    platform: "linux",
    toolchainPaths: {},
    exists: async () => false,
    run: async (executable, args) => {
      commands.push([executable, ...args].join(" "));
      return { exitCode: 1, stdout: "", stderr: "unavailable" };
    },
  };

  const status = await collectNativeStatus(root, operations);
  expect(status.targets).toMatchObject([{ platform: "android", projectPath: "android" }]);
  expect(status.toolchains).toMatchObject([{ platform: "android", status: "needs-setup" }]);
  expect(commands).toEqual(["java -version", "javac -version", "adb version", "emulator -version"]);
});
