import { expect, test } from "vitest";
import {
  inspectDesktopRelease,
  runDesktopRelease,
  type DesktopReleaseEnvironment,
} from "./desktop-release.js";

interface EnvironmentOptions {
  platform?: NodeJS.Platform;
  env?: Record<string, string | undefined>;
  dirs?: Record<string, string[]>;
  sizes?: Record<string, number>;
  mtimes?: Record<string, number>;
  runOk?: boolean;
}

function environment(files: Record<string, string>, options: EnvironmentOptions = {}) {
  const calls: {
    command: string;
    args: string[];
    cwd?: string;
    envOverlay?: Record<string, string | undefined>;
  }[] = [];
  const env: DesktopReleaseEnvironment = {
    readTextFile: (path) => files[path] ?? null,
    exists: (path) => path in files,
    join: (...parts) => parts.join("/"),
    platform: options.platform ?? "linux",
    env: options.env ?? {},
    readDir: (path) => options.dirs?.[path] ?? [],
    fileSize: (path) => options.sizes?.[path] ?? null,
    fileMtime: (path) => options.mtimes?.[path] ?? null,
    async run(command, args, cwd, envOverlay) {
      calls.push({ command, args, cwd, ...(envOverlay ? { envOverlay } : {}) });
      return { ok: options.runOk ?? true, stdout: "ok", stderr: "" };
    },
  };
  return { env, calls };
}

test("finds an electron-builder config file", () => {
  const { env } = environment({ "/proj/electron-builder.yml": "appId: com.example.app" });
  expect(inspectDesktopRelease(env, "/proj")).toMatchObject({
    status: "ready",
    reason: null,
    nextStep: null,
    configPath: "electron-builder.yml",
    outputDir: "dist",
  });
});

test("finds a build key in package.json", () => {
  const { env } = environment({
    "/proj/package.json": JSON.stringify({ build: { appId: "com.example.app" } }),
  });
  expect(inspectDesktopRelease(env, "/proj").configPath).toBe("package.json#build");
});

test("explains a project with no desktop configuration", () => {
  const { env } = environment({ "/proj/package.json": JSON.stringify({ name: "demo" }) });
  const result = inspectDesktopRelease(env, "/proj");
  expect(result.status).toBe("manual");
  expect(result.reason).toContain("electron-builder");
});

test("suggested desktop commands with no built-in config wait for the Owner", async () => {
  const { env, calls } = environment({
    "/proj/amble.publish.json": JSON.stringify({
      scripts: [{ id: "build", label: "Build", command: "node", args: ["scripts/build.mjs"] }],
      desktop: { scripts: ["build"] },
    }),
  });
  const suggested = inspectDesktopRelease(env, "/proj");
  expect(suggested).toMatchObject({
    status: "manual",
    reason: expect.stringContaining("None has been added"),
    nextStep: expect.stringContaining("Custom"),
  });
  expect(suggested.scripts).toBeUndefined();
  await expect(runDesktopRelease(env, "/proj")).rejects.toThrow(/suggests its own desktop/);
  expect(calls).toEqual([]);
});

test("saved desktop commands take precedence without making the raw builder runnable", async () => {
  const { env, calls } = environment({
    "/proj/electron-builder.yml": "appId: example.app\npublish: github",
    "/proj/amble.publish.json": JSON.stringify({
      scripts: [
        {
          id: "build",
          label: "Build Windows locally",
          command: "node",
          args: ["scripts/build.mjs"],
        },
      ],
      desktop: { scripts: ["build"] },
    }),
  });
  // Only a suggestion so far: no project command is offered, and Amble's built-in
  // electron-builder path stays available.
  const suggested = inspectDesktopRelease(env, "/proj");
  expect(suggested).toMatchObject({ status: "ready", configPath: "electron-builder.yml" });
  expect(suggested.scripts).toBeUndefined();

  env.ownerPublishConfig = () => ({
    version: 1,
    projectRoot: "/proj",
    versionBump: null,
    scripts: [
      { id: "mine", label: "Mine", program: "node", args: ["m.mjs"], desktop: true, pin: null },
    ],
  });
  expect(inspectDesktopRelease(env, "/proj")).toMatchObject({
    status: "manual",
    configPath: "amble.publish.json#desktop",
    scripts: [{ id: "mine", command: "node m.mjs" }],
    nextStep: expect.stringContaining("Custom"),
  });
  await expect(runDesktopRelease(env, "/proj")).rejects.toThrow(/own desktop build/);
  expect(calls).toEqual([]);
});

test("an invalid desktop group never falls back to uploading with electron-builder", async () => {
  const { env, calls } = environment({
    "/proj/electron-builder.yml": "appId: example.app\npublish: github",
    "/proj/amble.publish.json": JSON.stringify({ desktop: { scripts: ["missing"] } }),
  });
  await expect(runDesktopRelease(env, "/proj")).rejects.toThrow(/not configured correctly/);
  expect(calls).toEqual([]);
});

test("reads the publish provider from a YAML list, mapping and shorthand", () => {
  const list = environment({
    "/proj/electron-builder.yml": "appId: x\npublish:\n  - provider: github\n    owner: me",
  });
  expect(inspectDesktopRelease(list.env, "/proj").publish).toEqual({
    provider: "github",
    opaque: false,
  });

  const mapping = environment({
    "/proj/electron-builder.yml": "appId: x\npublish:\n  provider: s3\n  bucket: b",
  });
  expect(inspectDesktopRelease(mapping.env, "/proj").publish.provider).toBe("s3");

  const shorthand = environment({ "/proj/electron-builder.yml": "appId: x\npublish: generic\n" });
  expect(inspectDesktopRelease(shorthand.env, "/proj").publish.provider).toBe("generic");
});

test("reads the publish provider from a package.json build key", () => {
  const { env } = environment({
    "/proj/package.json": JSON.stringify({
      build: { appId: "x", publish: { provider: "github", owner: "me" } },
    }),
  });
  expect(inspectDesktopRelease(env, "/proj").publish).toEqual({
    provider: "github",
    opaque: false,
  });
});

test("reports no destination when the readable config has no publish key", () => {
  const { env } = environment({ "/proj/electron-builder.yml": "appId: com.example.app" });
  expect(inspectDesktopRelease(env, "/proj").publish).toEqual({ provider: null, opaque: false });
});

test("treats an unreadable config as opaque, not as a missing destination", () => {
  const { env } = environment({
    "/proj/electron-builder.js": "module.exports = { publish: [{ provider: 'github' }] }",
  });
  expect(inspectDesktopRelease(env, "/proj").publish).toEqual({ provider: null, opaque: true });
});

test("treats an unresolved publish key as opaque, not absent", () => {
  const { env } = environment({
    "/proj/electron-builder.yml": "appId: x\npublish:\n  provider: ${env.PROVIDER}",
  });
  expect(inspectDesktopRelease(env, "/proj").publish).toEqual({ provider: null, opaque: true });
});

test("refuses an upload when the project declares no publish destination", async () => {
  const { env, calls } = environment({ "/proj/electron-builder.yml": "appId: com.example.app" });
  await expect(runDesktopRelease(env, "/proj")).rejects.toThrowError(/publish destination/);
  expect(calls).toHaveLength(0);
});

test("allows installers-only without a declared publish destination", async () => {
  const { env, calls } = environment({ "/proj/electron-builder.yml": "appId: com.example.app" });
  await runDesktopRelease(env, "/proj", { destination: "local" });
  expect(calls[0].args).toContain("never");
});

test("allows an upload when the configuration is opaque", async () => {
  const { env, calls } = environment({
    "/proj/electron-builder.js": "module.exports = { publish: [{ provider: 'github' }] }",
  });
  await runDesktopRelease(env, "/proj");
  expect(calls[0].args).toContain("always");
});

test("refuses to run without a configuration", async () => {
  const { env, calls } = environment({ "/proj/package.json": JSON.stringify({ name: "demo" }) });
  await expect(runDesktopRelease(env, "/proj")).rejects.toThrowError(/electron-builder/);
  expect(calls).toHaveLength(0);
});

test("runs electron-builder when a configuration exists", async () => {
  const { env, calls } = environment({
    "/proj/electron-builder.yml": "appId: com.example.app\npublish:\n  provider: github",
  });
  const result = await runDesktopRelease(env, "/proj");
  expect(result.ok).toBe(true);
  expect(calls[0]).toEqual({
    command: "npx",
    args: ["--no-install", "electron-builder", "--publish", "always"],
    cwd: "/proj",
  });
});

test("marks macOS unsupported on a non-Mac host and reports the host platform", () => {
  const { env } = environment(
    { "/proj/electron-builder.yml": "appId: com.example.app" },
    { platform: "linux" },
  );
  const result = inspectDesktopRelease(env, "/proj");
  expect(result.hostPlatform).toBe("linux");
  expect(result.targets.find((target) => target.id === "mac")).toMatchObject({
    supported: false,
  });
  expect(result.targets.find((target) => target.id === "win")).toMatchObject({ supported: true });
});

test("selects build targets and keeps installers local", async () => {
  const { env, calls } = environment({ "/proj/electron-builder.yml": "appId: com.example.app" });
  await runDesktopRelease(env, "/proj", { targets: ["win", "linux"], destination: "local" });
  expect(calls[0].args).toEqual([
    "--no-install",
    "electron-builder",
    "--win",
    "--linux",
    "--publish",
    "never",
  ]);
});

test("skip signing removes signing credentials and notarization for a macOS build", async () => {
  const { env, calls } = environment(
    { "/proj/electron-builder.yml": "appId: com.example.app\npublish:\n  provider: github" },
    { platform: "darwin", env: { CSC_LINK: "/tmp/cert.p12", APPLE_ID: "me@example.com" } },
  );
  await runDesktopRelease(env, "/proj", { targets: ["mac"], signing: "skip" });
  expect(calls[0].args).toContain("-c.forceCodeSigning=false");
  expect(calls[0].args).toContain("-c.mac.identity=null");
  expect(calls[0].args).toContain("-c.mac.notarize=false");
  expect(calls[0].envOverlay).toMatchObject({
    CSC_LINK: undefined,
    CSC_IDENTITY_AUTO_DISCOVERY: "false",
  });
});

test("refuses a macOS target on a non-Mac host before running", async () => {
  const { env, calls } = environment(
    { "/proj/electron-builder.yml": "appId: com.example.app" },
    { platform: "win32" },
  );
  await expect(runDesktopRelease(env, "/proj", { targets: ["mac"] })).rejects.toThrowError(
    /macOS builds require a Mac/,
  );
  expect(calls).toHaveLength(0);
});

test("refuses a mixed target list when one target is unsupported", async () => {
  const { env, calls } = environment(
    { "/proj/electron-builder.yml": "appId: com.example.app" },
    { platform: "linux" },
  );
  await expect(runDesktopRelease(env, "/proj", { targets: ["linux", "mac"] })).rejects.toThrowError(
    /macOS builds require a Mac/,
  );
  expect(calls).toHaveLength(0);
});

test("detects signing credentials and configuration", () => {
  const withEnv = environment(
    { "/proj/electron-builder.yml": "appId: com.example.app" },
    { env: { WIN_CSC_LINK: "/tmp/win.pfx" } },
  );
  expect(inspectDesktopRelease(withEnv.env, "/proj").signing.configured).toBe(true);

  const withConfig = environment({
    "/proj/electron-builder.yml": "mac:\n  notarize: true\n",
  });
  expect(inspectDesktopRelease(withConfig.env, "/proj").signing.configured).toBe(true);

  const without = environment({ "/proj/electron-builder.yml": "appId: com.example.app" });
  expect(inspectDesktopRelease(without.env, "/proj").signing.configured).toBe(false);
});

test("reads the configured output directory", () => {
  const { env } = environment({
    "/proj/package.json": JSON.stringify({
      build: { appId: "com.example.app", directories: { output: "release" } },
    }),
  });
  expect(inspectDesktopRelease(env, "/proj").outputDir).toBe("release");
});

test("lists installers produced by the run", async () => {
  const now = Date.now();
  const { env } = environment(
    { "/proj/electron-builder.yml": "appId: com.example.app" },
    {
      dirs: { "/proj/dist": ["Setup.exe", "builder.yml", "old.exe"] },
      sizes: { "/proj/dist/Setup.exe": 1024, "/proj/dist/old.exe": 512 },
      mtimes: { "/proj/dist/Setup.exe": now, "/proj/dist/old.exe": now - 60000 },
    },
  );
  const result = await runDesktopRelease(env, "/proj", { destination: "local" });
  expect(result.artifacts).toEqual([{ path: "dist/Setup.exe", bytes: 1024 }]);
  expect(result.outputDir).toBe("dist");
});
