import { mkdtemp, writeFile, mkdir, symlink, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, test, expect } from "vitest";
import { assertDeveloperSourceAccess, assertDeveloperWorkspaceFileAccess } from "./service.js";

const roots: string[] = [];
afterEach(async () => {
  for (const root of roots.splice(0)) await rm(root, { recursive: true, force: true });
});

test("native build locations open only admitted native text source", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-native-source-"));
  roots.push(root);
  for (const file of [
    "App.swift",
    "Activity.kt",
    "build.gradle.kts",
    "App.java",
    "Bridge.mm",
    "module.cpp",
    "module.hpp",
    "main.dart",
  ]) {
    await writeFile(path.join(root, file), "native source");
    await expect(
      assertDeveloperSourceAccess({ root, relativePath: file }),
    ).resolves.toBeUndefined();
  }
  await mkdir(path.join(root, ".lyre"));
  await mkdir(path.join(root, ".amble"));
  await mkdir(path.join(root, "node_modules"));
  await mkdir(path.join(root, ".ssh"));
  await mkdir(path.join(root, ".dart_tool"));
  await mkdir(path.join(root, ".pub-cache"));
  for (const file of [
    "credentials.swift",
    ".env.kt",
    ".lyre/App.swift",
    ".amble/App.swift",
    "node_modules/App.swift",
    ".ssh/key.cpp",
    "App.dylib",
    "App.class",
    "credentials.dart",
    ".env.dart",
    ".dart_tool/generated.dart",
    ".pub-cache/dependency.dart",
    "app.dill",
  ]) {
    await writeFile(path.join(root, file), "private or binary content");
    await expect(assertDeveloperSourceAccess({ root, relativePath: file })).rejects.toThrow(
      "DEVELOPER_SOURCE_DENIED",
    );
  }
});

test("developer source protects secrets, outside roots and linked paths using the existing gateway", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "amble-developer-source-"));
  roots.push(root);
  const project = path.join(root, "project"),
    outside = path.join(root, "other");
  await mkdir(project);
  await mkdir(outside);
  await writeFile(path.join(project, "main.ts"), "export const count = 1;");
  await writeFile(path.join(project, ".env"), "PRIVATE=value");
  await writeFile(path.join(project, "credentials.json"), "{}");
  await writeFile(path.join(outside, "other.ts"), "export const other = true;");
  // Directory junctions work on Windows without symlink privilege.
  await symlink(
    outside,
    path.join(project, "linked"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await expect(
    assertDeveloperSourceAccess({ root: project, relativePath: "main.ts" }),
  ).resolves.toBeUndefined();
  for (const relativePath of [".env", "credentials.json", "../other/other.ts", "linked/other.ts"])
    await expect(assertDeveloperSourceAccess({ root: project, relativePath })).rejects.toThrow();
  await writeFile(path.join(project, "large.ts"), "x".repeat(128 * 1024 + 1));
  await writeFile(path.join(project, "budget.xlsx"), Buffer.alloc(200_000));
  await expect(
    assertDeveloperWorkspaceFileAccess({ root: project, relativePath: "budget.xlsx" }),
  ).resolves.toBeUndefined();
  await expect(
    assertDeveloperSourceAccess({ root: project, relativePath: "budget.xlsx" }),
  ).rejects.toThrow();
  await writeFile(path.join(project, "huge.xlsx"), Buffer.alloc(8 * 1024 * 1024 + 1));
  for (const relativePath of [
    "huge.xlsx",
    "credentials.xlsx",
    "linked/budget.xlsx",
    "../other/budget.xlsx",
  ])
    await expect(
      assertDeveloperWorkspaceFileAccess({ root: project, relativePath }),
    ).rejects.toThrow();
  await expect(
    assertDeveloperSourceAccess({ root: project, relativePath: "large.ts" }),
  ).rejects.toThrow("DEVELOPER_SOURCE_DENIED");
});
