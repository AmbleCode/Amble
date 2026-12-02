import { expect, test } from "vitest";
import {
  listScreenshotScaffolds,
  writeScreenshotScaffold,
  type ScreenshotScaffoldEnvironment,
} from "./screenshot-setup.js";

function environment(files: Record<string, string>) {
  const written = new Map<string, string>();
  const dirs = new Set<string>();
  const env: ScreenshotScaffoldEnvironment = {
    readTextFile: (path) => written.get(path) ?? files[path] ?? null,
    exists: (path) => written.has(path) || path in files,
    ensureDir: (path) => dirs.add(path),
    writeTextFile: (path, content) => written.set(path, content),
    createTextFile: (path, content) => {
      if (written.has(path) || path in files) throw new Error("exists");
      written.set(path, content);
    },
    readDir: () => ["App.xcworkspace"],
    join: (...parts) => parts.join("/"),
  };
  return { env, written, dirs };
}

test("reports which starter files are missing", () => {
  const { env } = environment({ "/proj/Snapfile": "devices([])" });
  const items = listScreenshotScaffolds(env, "/proj");
  expect(items.find((item) => item.id === "ios-snapfile")?.exists).toBe(true);
  expect(items.find((item) => item.id === "android-screengrabfile")?.exists).toBe(false);
});

test("writes a starter file and creates its folder", () => {
  const { env, written, dirs } = environment({});
  const result = writeScreenshotScaffold(env, {
    cwd: "/proj",
    scaffoldId: "ios-ui-test",
  });
  expect(result.status).toBe("written");
  expect(written.has("/proj/ios/SnapshotUITests.swift")).toBe(true);
  expect(dirs.has("/proj/ios")).toBe(true);
});

test("never overwrites an existing file", () => {
  const { env, written } = environment({ "/proj/Snapfile": "original" });
  const result = writeScreenshotScaffold(env, { cwd: "/proj", scaffoldId: "ios-snapfile" });
  expect(result.status).toBe("refused");
  expect(written.has("/proj/Snapfile")).toBe(false);
});

test("refuses a scaffold id the host does not define", () => {
  const { env } = environment({});
  expect(() =>
    writeScreenshotScaffold(env, { cwd: "/proj", scaffoldId: "arbitrary" as never }),
  ).toThrowError(/not one Amble can create/);
});

test("native test starters cannot fabricate an Android or iOS project", () => {
  const { env, written, dirs } = environment({});
  env.readDir = () => [];
  for (const scaffoldId of ["ios-ui-test", "android-instrumentation-test"] as const) {
    expect(writeScreenshotScaffold(env, { cwd: "/proj", scaffoldId }).status).toBe("refused");
  }
  expect(written.size).toBe(0);
  expect(dirs.size).toBe(0);
});

test("preview is exact generated content and preserves an existing fastlane config", () => {
  const { env, written } = environment({ "/proj/fastlane/Snapfile": "owner draft" });
  const preview = listScreenshotScaffolds(env, "/proj").find((item) => item.id === "ios-snapfile")!;
  expect(preview.path).toBe("fastlane/Snapfile");
  expect(preview.exists).toBe(true);
  expect(preview.content).toContain("clear_previous_screenshots(false)");
  expect(preview.content).not.toContain("owner draft");
  expect(writeScreenshotScaffold(env, { cwd: "/proj", scaffoldId: preview.id }).status).toBe(
    "refused",
  );
  expect(written.size).toBe(0);
});

test("an exclusive creation race preserves the other writer and redacts filesystem errors", () => {
  const files: Record<string, string> = {};
  const { env } = environment(files);
  env.createTextFile = (path) => {
    files[path] = "other writer";
    throw new Error("private host path");
  };
  expect(writeScreenshotScaffold(env, { cwd: "/proj", scaffoldId: "ios-snapfile" })).toMatchObject({
    status: "refused",
  });
  expect(files["/proj/fastlane/Snapfile"]).toBe("other writer");
});

test("Snapfile preview and created content include the actual generated workspace", () => {
  const { env, written } = environment({});
  const preview = listScreenshotScaffolds(env, "/proj").find((item) => item.id === "ios-snapfile")!;
  expect(preview.content).toContain('workspace("ios/App.xcworkspace")');
  writeScreenshotScaffold(env, { cwd: "/proj", scaffoldId: "ios-snapfile" });
  expect(written.get("/proj/fastlane/Snapfile")).toBe(preview.content);
});
