import { mkdir, readFile, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { afterEach, expect, test } from "vitest";
import { readPaseoConfig } from "../../../utils/worktree.js";
import { classifyPreview } from "./classification.js";
import {
  configurePreview,
  inspectPreview,
  inspectPreviewLaunch,
  prepareProjectReadiness,
} from "./inspect.js";
import { createTempDir, removeTempDir } from "../../../test-utils/temp-dir.js";

const roots: string[] = [];
async function fixture() {
  const root = await createTempDir("amble-preview-inspect-", { cleanup: "manual" });
  roots.push(root);
  return root;
}
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => removeTempDir(root)));
});

test("prefers a live web script to a stale production build", () => {
  expect(
    classifyPreview({
      metadata: { dependencies: { vite: "1" }, scripts: { dev: "vite" } },
      files: new Set(["dist/index.html", "pnpm-lock.yaml"]),
    }),
  ).toEqual({
    framework: "web",
    packageManager: "pnpm",
    kind: "web-service",
    script: "dev",
    staticRoot: "dist",
    hasPaseoConfig: false,
  });
});

test("native Expo and Electron projects are not advertised as web previews", () => {
  for (const dependency of ["expo", "electron"] as const) {
    expect(
      classifyPreview({
        metadata: { dependencies: { [dependency]: "1" }, scripts: { start: "start" } },
        files: new Set(),
      }).kind,
    ).toBe("native-required");
  }
});

test("recognizes native mobile projects without requiring a web build", () => {
  const cases = [
    {
      framework: "react-native",
      metadata: { dependencies: { "react-native": "1" }, scripts: { android: "native" } },
      files: new Set<string>(),
    },
    { framework: "flutter", metadata: {}, files: new Set(["pubspec.yaml"]) },
    { framework: "android", metadata: {}, files: new Set(["settings.gradle.kts"]) },
    { framework: "ios", metadata: {}, files: new Set(["ios/Podfile"]) },
  ] as const;

  for (const entry of cases) {
    expect(classifyPreview(entry)).toMatchObject({
      framework: entry.framework,
      kind: "native-required",
    });
  }
});

test("inspects native project markers from disk", async () => {
  const root = await fixture();
  await writeFile(path.join(root, "pubspec.yaml"), "name: sample\n");

  expect(await inspectPreview(root)).toMatchObject({
    framework: "flutter",
    kind: "native-required",
  });
});

test("inspects Swift projects without requiring CocoaPods metadata", async () => {
  const root = await fixture();
  await mkdir(path.join(root, "Demo.xcodeproj"));

  expect(await inspectPreview(root)).toMatchObject({
    framework: "ios",
    kind: "native-required",
    nativeProject: {
      targets: [
        {
          platform: "ios",
          kind: "ios-xcode-project",
          projectPath: "Demo.xcodeproj",
          displayName: "Demo",
        },
      ],
    },
  });
});

test("Expo web takes precedence over its native start script", () => {
  const result = classifyPreview({
    metadata: { dependencies: { expo: "1" }, scripts: { start: "native", web: "web" } },
    files: new Set(["yarn.lock"]),
  });
  expect(result.kind).toBe("web-service");
  expect(result.script).toBe("web");
  expect(result.packageManager).toBe("yarn");
});

test("proposes a loopback Flutter web service from contained default target markers", async () => {
  const root = await fixture();
  await writeFile(path.join(root, "pubspec.yaml"), "name: sample\n");
  await mkdir(path.join(root, "web"));
  await mkdir(path.join(root, "lib"));
  await mkdir(path.join(root, "build/web"), { recursive: true });
  await writeFile(path.join(root, "web/index.html"), "<html></html>");
  await writeFile(path.join(root, "lib/main.dart"), "void main() {}\n");
  await writeFile(path.join(root, "build/web/index.html"), "stale build");
  expect(await inspectPreview(root)).toMatchObject({
    framework: "flutter",
    packageManager: "flutter",
    kind: "web-service",
    staticRoot: "build/web",
  });
  expect(await inspectPreviewLaunch(root, 8899)).toEqual({
    status: "ready",
    scripts: {
      preview: {
        type: "service",
        port: 8899,
        command: "flutter run -d web-server --web-hostname 127.0.0.1 --web-port 8899",
      },
    },
  });
  await expect(readFile(path.join(root, "amble.json"))).rejects.toMatchObject({ code: "ENOENT" });
  await writeFile(path.join(root, "paseo.json"), "{}");
  expect(await inspectPreviewLaunch(root, 8899)).toMatchObject({ status: "manual" });
});

test("Flutter without a default web target stays manual; built web output is static", () => {
  for (const markers of [
    ["pubspec.yaml", "web/index.html"],
    ["pubspec.yaml", "lib/main.dart"],
  ]) {
    expect(classifyPreview({ metadata: {}, files: new Set(markers) }).kind).toBe("native-required");
  }
  expect(
    classifyPreview({ metadata: {}, files: new Set(["pubspec.yaml", "build/web/index.html"]) }),
  ).toMatchObject({
    framework: "flutter",
    kind: "static",
    staticRoot: "build/web",
  });
});

test("Flutter web target markers cannot escape the selected project", async () => {
  const root = await fixture();
  const outside = await fixture();
  await writeFile(path.join(root, "pubspec.yaml"), "name: sample\n");
  await writeFile(path.join(outside, "index.html"), "outside");
  await symlink(outside, path.join(root, "web"), "junction");
  await expect(inspectPreviewLaunch(root, 8899)).rejects.toThrow("escapes the project");
});

test("Expo with web dependencies but no launch script needs configuration, not native capture", () => {
  expect(
    classifyPreview({
      metadata: { dependencies: { expo: "1", "react-native-web": "1", "react-dom": "1" } },
      files: new Set(),
    }),
  ).toMatchObject({ framework: "expo", kind: "unsupported", script: null });
});

test("reports a Capacitor web layer without claiming native input support", () => {
  expect(
    classifyPreview({
      metadata: { dependencies: { "@capacitor/core": "1" }, scripts: { serve: "vite" } },
      files: new Set(["bun.lock"]),
    }),
  ).toMatchObject({
    framework: "capacitor",
    packageManager: "bun",
    kind: "web-service",
    script: "serve",
  });
});

test("an Electron companion page is a static surface, not desktop video", () => {
  expect(
    classifyPreview({
      metadata: { dependencies: { electron: "1" } },
      files: new Set(["dist/landing/index.html"]),
    }),
  ).toMatchObject({ framework: "electron", kind: "static", staticRoot: "dist/landing" });
});

test("unknown projects remain unsupported", () => {
  expect(classifyPreview({ metadata: {}, files: new Set() })).toMatchObject({
    framework: "unknown",
    kind: "unsupported",
    script: null,
    staticRoot: null,
  });
});

test("inspects a real local project without modifying its configuration", async () => {
  const root = await fixture();
  const metadata = JSON.stringify({
    dependencies: { vite: "1" },
    scripts: { dev: "do-not-execute" },
  });
  const configured = '{"scripts":{"custom":{"command":"do-not-execute"}}}';
  await writeFile(path.join(root, "package.json"), metadata);
  await writeFile(path.join(root, "paseo.json"), configured);
  expect(await inspectPreview(root)).toMatchObject({
    kind: "web-service",
    hasPaseoConfig: true,
    script: "dev",
  });
  expect(await readFile(path.join(root, "package.json"), "utf8")).toBe(metadata);
  expect(await readFile(path.join(root, "paseo.json"), "utf8")).toBe(configured);
});

test("rejects malformed and oversized metadata", async () => {
  const root = await fixture();
  await writeFile(path.join(root, "package.json"), "{");
  await expect(inspectPreview(root)).rejects.toThrow();
  await writeFile(path.join(root, "package.json"), " ".repeat(128 * 1024 + 1));
  await expect(inspectPreview(root)).rejects.toThrow("exceeds 128 KiB");
});

test("launch planning reads the real project and never writes its proposal", async () => {
  const root = await fixture();
  const metadata = JSON.stringify({ dependencies: { vite: "1" }, scripts: { dev: "vite" } });
  await writeFile(path.join(root, "package.json"), metadata);
  expect(await inspectPreviewLaunch(root, 5173)).toMatchObject({ status: "ready" });
  await expect(readFile(path.join(root, "amble.json"))).rejects.toMatchObject({ code: "ENOENT" });
  expect(await readFile(path.join(root, "package.json"), "utf8")).toBe(metadata);
});

test.each([0, 65536, 1.5, NaN])("launch planning rejects invalid port %s", async (port) => {
  const root = await fixture();
  await writeFile(
    path.join(root, "package.json"),
    JSON.stringify({ dependencies: { vite: "1" }, scripts: { dev: "vite" } }),
  );
  await expect(inspectPreviewLaunch(root, port)).rejects.toThrow(
    "Preview port must be an integer between 1 and 65535",
  );
});

test("static planning proposes the existing service owner without writing project files", async () => {
  const root = await fixture();
  await writeFile(path.join(root, "index.html"), "<h1>App</h1>");
  expect(await inspectPreviewLaunch(root, 5173)).toMatchObject({
    status: "ready",
    scripts: { preview: { command: "paseo preview serve . --port 5173" } },
  });
  await expect(readFile(path.join(root, "amble.json"))).rejects.toMatchObject({ code: "ENOENT" });
  expect(await readFile(path.join(root, "index.html"), "utf8")).toBe("<h1>App</h1>");
});

test("explicit configuration creates a service and preserves it on repeated setup", async () => {
  const root = await fixture();
  await writeFile(
    path.join(root, "package.json"),
    JSON.stringify({ dependencies: { vite: "1" }, scripts: { dev: "vite" } }),
  );
  const { configPath } = await configurePreview(root, 5173);
  const original = await readFile(configPath, "utf8");
  expect(await readPaseoConfig(root)).toEqual({ ok: true, config: JSON.parse(original) });
  expect(JSON.parse(original)).toEqual({
    scripts: {
      preview: {
        type: "service",
        port: 5173,
        command: "npm run dev -- --host 127.0.0.1 --port 5173 --strictPort",
      },
    },
  });
  await expect(configurePreview(root, 6000)).rejects.toThrow(
    "existing amble.json, lyre.json or paseo.json",
  );
  expect(await readFile(configPath, "utf8")).toBe(original);
});

test("unsupported configuration never creates a config", async () => {
  const root = await fixture();
  await expect(configurePreview(root, 5173)).rejects.toThrow("separate launch adapter");
  await expect(readFile(path.join(root, "amble.json"))).rejects.toMatchObject({ code: "ENOENT" });
});

test("concurrent configuration creates one complete file without overwriting", async () => {
  const root = await fixture();
  await writeFile(
    path.join(root, "package.json"),
    JSON.stringify({ dependencies: { vite: "1" }, scripts: { dev: "vite" } }),
  );
  const results = await Promise.allSettled([
    configurePreview(root, 5173),
    configurePreview(root, 5173),
  ]);
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
  expect(JSON.parse(await readFile(path.join(root, "amble.json"), "utf8"))).toMatchObject({
    scripts: { preview: { type: "service", port: 5173 } },
  });
});

test("rejects linked preview markers outside the selected project", async () => {
  const root = await fixture();
  const project = path.join(root, "project");
  const outside = path.join(root, "outside");
  await mkdir(project);
  await mkdir(outside);
  await writeFile(path.join(outside, "index.html"), "outside project");
  await symlink(
    outside,
    path.join(project, "dist"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await expect(inspectPreview(project)).rejects.toThrow("escapes the project");
});

test.each(["amble.json", "lyre.json", "paseo.json"])(
  "inspection and auto-configuration preserve existing %s",
  async (name) => {
    const root = await fixture();
    await writeFile(
      path.join(root, "package.json"),
      '{"dependencies":{"vite":"1"},"scripts":{"dev":"vite"}}',
    );
    const saved = '{"scripts":{"custom":{"command":"keep"}}}';
    await writeFile(path.join(root, name), saved);
    expect(await inspectPreview(root)).toMatchObject({ hasPaseoConfig: true });
    expect(await inspectPreviewLaunch(root, 5173)).toMatchObject({ status: "manual" });
    await expect(configurePreview(root, 5173)).rejects.toThrow(
      "existing amble.json, lyre.json or paseo.json",
    );
    expect(await prepareProjectReadiness(root)).toMatchObject({ applied: false, configPath: null });
    expect(await readFile(path.join(root, name), "utf8")).toBe(saved);
    for (const other of ["amble.json", "lyre.json", "paseo.json"].filter((file) => file !== name))
      await expect(readFile(path.join(root, other))).rejects.toMatchObject({ code: "ENOENT" });
  },
);
