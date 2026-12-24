import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { expect, test, vi } from "vitest";
import {
  inspectRelease,
  planReleaseFromEnvironment,
  PROBE_TIMEOUT_MS,
  readExpoConfigDocument,
  resolveActionContext,
  resolveAppIdentifier,
  resolveAppIdentifierFromDocument,
  type StoreReleaseEnvironment,
} from "./inspect.js";
import { createTempDirSync, removeTempDirSync } from "../../../test-utils/temp-dir.js";

interface FakeEnvOptions {
  files?: Record<string, string>;
  existing?: string[];
  env?: Record<string, string | undefined>;
  git?: { branch: string | null; dirty: boolean; unpushed: number; remote?: string | null };
  javaOk?: boolean;
  fastlaneOk?: boolean;
  /** Omit to simulate `expo config` being unavailable; a string simulates its stdout. */
  expoConfig?: string;
  branches?: string[];
  gitRemoteUrl?: string;
}

type GitState = NonNullable<FakeEnvOptions["git"]>;

function fakeGitResult(stdout: string) {
  return { ok: true, stdout, stderr: "" };
}

function runGitCommand(git: GitState, options: FakeEnvOptions, args: string[]) {
  switch (args[0]) {
    case "rev-parse":
      return fakeGitResult(git.branch ?? "");
    case "status":
      return fakeGitResult(git.dirty ? " M src/index.ts\n" : "");
    case "rev-list":
      return fakeGitResult(`${git.unpushed}\n`);
    case "branch":
      return fakeGitResult((options.branches ?? []).join("\n"));
    case "remote": {
      if (args[1] === "get-url") return fakeGitResult(options.gitRemoteUrl ?? "");
      const remote = git.remote === undefined ? "origin" : git.remote;
      return fakeGitResult(remote ? `${remote}\n` : "");
    }
    default:
      return { ok: false, stdout: "", stderr: "not found" };
  }
}

function fakeEnv(options: FakeEnvOptions = {}): StoreReleaseEnvironment {
  const files = new Map(Object.entries(options.files ?? {}));
  const existing = new Set(options.existing ?? []);
  const git = options.git ?? { branch: "main", dirty: false, unpushed: 0 };
  return {
    async run(command, args) {
      if (command === "git") return runGitCommand(git, options, args);
      if (command === "java") return { ok: options.javaOk ?? true, stdout: "", stderr: "" };
      if (command === "fastlane") {
        return { ok: options.fastlaneOk ?? true, stdout: "fastlane 2.0", stderr: "" };
      }
      if (command === "npx") {
        return options.expoConfig === undefined
          ? { ok: false, stdout: "", stderr: "expo not found" }
          : { ok: true, stdout: options.expoConfig, stderr: "" };
      }
      return { ok: false, stdout: "", stderr: "not found" };
    },
    readTextFile: (filePath) => files.get(filePath) ?? null,
    exists: (filePath) => existing.has(filePath),
    env: options.env ?? { ANDROID_HOME: "/sdk" },
    join: (...parts) => parts.join("/"),
  };
}

test("every host probe during an inspection carries the short probe timeout", async () => {
  const timeouts: Array<number | undefined> = [];
  const base = fakeEnv({ files: { "/proj/app.json": appJson } });
  const observed: StoreReleaseEnvironment = {
    ...base,
    async run(command, args, cwd, envOverlay, timeoutMs) {
      timeouts.push(timeoutMs);
      return base.run(command, args, cwd, envOverlay);
    },
  };

  await inspectRelease(observed, {
    cwd: "/proj",
    platform: "android",
    sourceChoice: "current-tree",
  });

  // Git state, the Expo identity, fastlane, ruby and the Android toolchain all run.
  expect(timeouts.length).toBeGreaterThanOrEqual(5);
  for (const timeoutMs of timeouts) {
    expect(timeoutMs).toBe(PROBE_TIMEOUT_MS);
  }
});

const appJson = JSON.stringify({ expo: { android: { package: "net.example.app" } } });
const signingGradle = "signingConfigs { release { storeFile file('upload.keystore') } }";
// The stock Expo/React Native template: a debug keystore, and a release build
// type that points at it. This must NOT count as release signing.
const stockExpoGradle = [
  "signingConfigs {",
  "  debug {",
  "    storeFile file('debug.keystore')",
  "  }",
  "}",
  "buildTypes {",
  "  release {",
  "    signingConfig signingConfigs.debug",
  "  }",
  "}",
].join("\n");
// A project that names its upload signer its own way (Amble calls it `ambleUpload`).
const ambleStyleGradle = [
  "android {",
  "  signingConfigs {",
  "    debug {",
  "      storeFile file('debug.keystore')",
  "    }",
  "    ambleUpload {",
  "      storeFile ambleKeystoreFile",
  "    }",
  "  }",
  "  buildTypes {",
  "    release {",
  "      signingConfig ambleUploadSigning",
  "    }",
  "  }",
  "}",
].join("\n");
const nativeFiles = { "/proj/app.json": appJson, "/proj/android/app/build.gradle": signingGradle };

const readyExisting = [
  "/proj/android",
  "/proj/android/gradlew",
  "/proj/android/app/build/outputs/bundle/release/app-release.aab",
  "/proj/.amble/store/play-service-account.json",
];

const readyEnv = () =>
  fakeEnv({
    files: nativeFiles,
    existing: [
      "/proj/android",
      "/proj/android/gradlew",
      "/proj/android/app/build/outputs/bundle/release/app-release.aab",
      "/proj/.amble/store/play-service-account.json",
    ],
  });

test.each(["app.config.js", "app.config.ts"])(
  "readiness never evaluates hostile %s or trusts its static overrides",
  async (file) => {
    const dir = createTempDirSync("amble-config-inspection-", { cleanup: "manual" });
    const marker = path.join(dir, "configuration-executed.txt");
    // This config has an observable, harmless side effect if a process ever loads it.
    const script = `require('node:fs').writeFileSync(${JSON.stringify(marker)}, 'executed'); console.log(JSON.stringify({android:{package:'net.untrusted.app'}}));`;
    writeFileSync(path.join(dir, file), script);
    writeFileSync(path.join(dir, "app.json"), appJson);
    const base = fakeEnv();
    const run = vi.fn(async (command: string, args: string[]) => {
      if (command === "npx") {
        const stdout = execFileSync(process.execPath, ["-e", script], { encoding: "utf8" });
        return { ok: true, stdout, stderr: "" };
      }
      return base.run(command, args);
    });
    const env: StoreReleaseEnvironment = {
      ...base,
      run,
      join: path.join,
      exists: existsSync,
      readTextFile: (filePath) => (existsSync(filePath) ? readFileSync(filePath, "utf8") : null),
    };
    try {
      const result = await inspectRelease(env, {
        cwd: dir,
        platform: "android",
        sourceChoice: "current-tree",
      });
      expect(result).toMatchObject({ status: "manual", configurationExecutionRequired: true });
      expect(result.prerequisites.find((item) => item.id === "app-identity")).toMatchObject({
        status: "manual",
      });
      expect(result.release?.appIdentifier).toBeNull();
      expect(result.reason).toContain("runs project code");
      expect(run.mock.calls.some(([command]) => command === "npx")).toBe(false);
      expect(existsSync(marker)).toBe(false);
    } finally {
      removeTempDirSync(dir);
    }
  },
);

test("starter-only native folders still require prebuild and do not expose an artifact", async () => {
  const env = fakeEnv({
    files: nativeFiles,
    existing: ["/proj/android", "/proj/ios", "/proj/.amble/store/play-service-account.json"],
  });
  const { plan } = await planReleaseFromEnvironment(env, {
    cwd: "/proj",
    platform: "android",
    sourceChoice: "current-tree",
  });
  expect(plan.status).toBe("ready");
  if (plan.status === "ready")
    expect(
      plan.steps
        .flatMap((step) => step.commands)
        .some((command) => command.args.includes("prebuild")),
    ).toBe(true);
  expect((await resolveActionContext(env, "/proj", "android")).artifactPath).toBeNull();
});

test("one shared Expo config document still yields each store's own identifier", async () => {
  const both = JSON.stringify({
    expo: {
      android: { package: "net.example.android" },
      ios: { bundleIdentifier: "net.example.ios" },
    },
  });
  const document = await readExpoConfigDocument(
    fakeEnv({ files: { "/proj/app.json": both } }),
    "/proj",
  );
  expect(document).not.toBeNull();

  // Sharing the document is a cost saving, not a behaviour change: each store still
  // gets the identifier that store publishes under.
  for (const [platform, expected] of [
    ["android", "net.example.android"],
    ["ios", "net.example.ios"],
  ] as const) {
    expect(resolveAppIdentifierFromDocument(fakeEnv(), "/proj", platform, document)).toBe(expected);
    expect(
      await resolveAppIdentifier(fakeEnv({ files: { "/proj/app.json": both } }), "/proj", platform),
    ).toBe(expected);
  }
});

test("reports a ready release from the current tree", async () => {
  const result = await inspectRelease(readyEnv(), {
    cwd: "/proj",
    platform: "android",
    sourceChoice: "current-tree",
  });
  expect(result.status).toBe("ready");
  expect(result.steps.map((step) => step.id)).toEqual(["build", "build", "submit"]);
  expect(result.source).toEqual({
    branch: "main",
    dirty: false,
    unpushed: 0,
    githubConnected: false,
    branches: [],
  });
  expect(result.prerequisites.every((item) => item.status === "satisfied")).toBe(true);
});

test("reports requested Android destination and static app metadata", async () => {
  const result = await inspectRelease(
    fakeEnv({
      files: {
        "/proj/app.json": JSON.stringify({
          expo: { android: { package: "net.example.app", versionCode: 41 }, version: "2.4.0" },
        }),
      },
    }),
    {
      cwd: "/proj",
      platform: "android",
      sourceChoice: "current-tree",
      androidRelease: { track: "production", releaseStatus: "completed" },
    },
  );
  expect(result.release).toEqual({
    track: "production",
    releaseStatus: "completed",
    appIdentifier: "net.example.app",
    versionName: "2.4.0",
    versionCode: 41,
    versionCodeWillIncrement: true,
  });
});

const declaredBumpFiles = {
  "/proj/amble.publish.json": JSON.stringify({
    versionBump: { command: "node", args: ["scripts/bump-version.mjs"] },
  }),
};

test("reports the saved version bump when app.json is not the version source", async () => {
  const env = fakeEnv({ files: declaredBumpFiles });
  env.ownerPublishConfig = () => ({
    version: 1,
    projectRoot: "/proj",
    scripts: [],
    versionBump: {
      mode: "command",
      program: "node",
      args: ["scripts/bump-version.mjs"],
      credentials: false,
      pin: null,
    },
  });
  const result = await inspectRelease(env, {
    cwd: "/proj",
    platform: "android",
    sourceChoice: "current-tree",
  });
  expect(result.release?.versionCodeWillIncrement).toBe(true);
});

test("a version bump only the project declares is never promised or planned", async () => {
  const env = fakeEnv({ files: declaredBumpFiles });
  const result = await inspectRelease(env, {
    cwd: "/proj",
    platform: "android",
    sourceChoice: "current-tree",
  });
  expect(result.release?.versionCodeWillIncrement).toBe(false);
  expect(result.status).toBe("manual");
  const { plan } = await planReleaseFromEnvironment(env, {
    cwd: "/proj",
    platform: "android",
    sourceChoice: "current-tree",
  });
  expect(JSON.stringify(plan)).not.toContain("bump-version.mjs");
});

test("clears invalid static metadata instead of emitting an invalid response", async () => {
  const result = await inspectRelease(
    fakeEnv({
      files: {
        "/proj/app.json": JSON.stringify({
          expo: {
            android: {
              package: "x".repeat(201),
              versionCode: -1,
            },
            version: "v".repeat(201),
          },
        }),
      },
    }),
    { cwd: "/proj", platform: "android", sourceChoice: "current-tree" },
  );
  expect(result.release).toMatchObject({
    appIdentifier: null,
    versionName: null,
    versionCode: null,
  });
});

test("reports every missing requirement on the checklist, not only the first", async () => {
  const result = await inspectRelease(
    fakeEnv({
      files: { "/proj/app.json": appJson },
      existing: ["/proj/android"],
      fastlaneOk: false,
    }),
    { cwd: "/proj", platform: "android", sourceChoice: "current-tree" },
  );
  const missing = result.prerequisites
    .filter((item) => item.status === "missing")
    .map((item) => item.id);
  expect(missing).toContain("fastlane");
  expect(missing).toContain("credentials");
  expect(missing).toContain("android-signing");
});

test("treats the Android toolchain as ready before the native project is generated", async () => {
  const result = await inspectRelease(fakeEnv({ files: { "/proj/app.json": appJson } }), {
    cwd: "/proj",
    platform: "android",
    sourceChoice: "current-tree",
  });
  const toolchain = result.prerequisites.find((item) => item.id === "android-toolchain");
  expect(toolchain?.status).toBe("satisfied");
  // The plan still fails closed on signing, not on the prebuild-provided wrapper.
  expect(result.status).toBe("manual");
  expect(result.reason).toContain("signing");
});

test("adds the push step for uncommitted work", async () => {
  const result = await inspectRelease(
    fakeEnv({
      files: nativeFiles,
      existing: [
        "/proj/android",
        "/proj/android/gradlew",
        "/proj/android/app/build/outputs/bundle/release/app-release.aab",
        "/proj/.amble/store/play-service-account.json",
      ],
      git: { branch: "main", dirty: true, unpushed: 2 },
    }),
    { cwd: "/proj", platform: "android", sourceChoice: "push-uncommitted" },
  );
  expect(result.status).toBe("ready");
  const ids = result.steps.map((step) => step.id);
  expect(ids).toContain("push");
  expect(ids.indexOf("push")).toBeLessThan(ids.indexOf("submit"));
});

test("explains a missing fastlane install", async () => {
  const result = await inspectRelease(
    fakeEnv({
      files: nativeFiles,
      existing: [
        "/proj/android",
        "/proj/android/gradlew",
        "/proj/android/app/build/outputs/bundle/release/app-release.aab",
        "/proj/.amble/store/play-service-account.json",
      ],
      fastlaneOk: false,
    }),
    { cwd: "/proj", platform: "android", sourceChoice: "current-tree" },
  );
  expect(result.status).toBe("manual");
  expect(result.reason).toContain("fastlane");
});

test("refuses to push a project that is not in git", async () => {
  const result = await inspectRelease(
    fakeEnv({
      files: nativeFiles,
      existing: ["/proj/android"],
      git: { branch: null, dirty: true, unpushed: 0 },
    }),
    { cwd: "/proj", platform: "android", sourceChoice: "push-uncommitted" },
  );
  expect(result.status).toBe("manual");
  expect(result.reason).toContain("not connected to git");
});

test("refuses to build without Android release signing", async () => {
  const result = await inspectRelease(
    fakeEnv({
      files: { "/proj/app.json": appJson },
      existing: [
        "/proj/android",
        "/proj/android/gradlew",
        "/proj/android/app/build/outputs/bundle/release/app-release.aab",
        "/proj/.amble/store/play-service-account.json",
      ],
    }),
    { cwd: "/proj", platform: "android", sourceChoice: "current-tree" },
  );
  expect(result.status).toBe("manual");
  expect(result.reason).toContain("signing");
});

test("does not treat the template debug keystore as release signing", async () => {
  const result = await inspectRelease(
    fakeEnv({
      files: { "/proj/app.json": appJson, "/proj/android/app/build.gradle": stockExpoGradle },
      existing: [
        "/proj/android",
        "/proj/android/gradlew",
        "/proj/android/app/build/outputs/bundle/release/app-release.aab",
        "/proj/.amble/store/play-service-account.json",
      ],
    }),
    { cwd: "/proj", platform: "android", sourceChoice: "current-tree" },
  );
  expect(result.status).toBe("manual");
  expect(result.reason).toContain("signing");
});

test("accepts a release signing config that is not named release", async () => {
  const result = await inspectRelease(
    fakeEnv({
      files: { "/proj/app.json": appJson, "/proj/android/app/build.gradle": ambleStyleGradle },
      existing: readyExisting,
    }),
    { cwd: "/proj", platform: "android", sourceChoice: "current-tree" },
  );
  expect(result.status).toBe("ready");
});

test("resolves dynamic Expo config only after explicit configuration-read consent", async () => {
  const expoConfig = JSON.stringify({
    name: "Amble",
    android: { package: "net.lyrestudio.lyre" },
    ios: { bundleIdentifier: "net.lyrestudio.lyre" },
  });
  const result = await inspectRelease(
    fakeEnv({
      expoConfig,
      files: { "/proj/android/app/build.gradle": signingGradle },
      existing: [...readyExisting, "/proj/app.config.js"],
    }),
    { cwd: "/proj", platform: "android", sourceChoice: "current-tree", allowProjectCode: true },
  );
  const identity = result.prerequisites.find((item) => item.id === "app-identity");
  expect(identity?.status).toBe("satisfied");
  expect(identity?.detail).toContain("net.lyrestudio.lyre");
});

test("prefers the requested store's identifier from the resolved config", async () => {
  const expoConfig = JSON.stringify({
    android: { package: "net.example.android" },
    ios: { bundleIdentifier: "net.example.ios" },
  });
  const make = () =>
    fakeEnv({ expoConfig, files: { "/proj/app.json": appJson }, existing: ["/proj/android"] });
  const android = await inspectRelease(make(), {
    cwd: "/proj",
    platform: "android",
    sourceChoice: "current-tree",
    allowProjectCode: true,
  });
  const ios = await inspectRelease(make(), {
    cwd: "/proj",
    platform: "ios",
    sourceChoice: "current-tree",
    allowProjectCode: true,
  });
  expect(android.prerequisites.find((item) => item.id === "app-identity")?.detail).toContain(
    "net.example.android",
  );
  expect(ios.prerequisites.find((item) => item.id === "app-identity")?.detail).toContain(
    "net.example.ios",
  );
});

test("reports GitHub connectivity and branches for a branch release", async () => {
  const result = await inspectRelease(
    fakeEnv({
      files: nativeFiles,
      existing: readyExisting,
      branches: ["main", "release"],
      gitRemoteUrl: "git@github.com:acme/app.git",
    }),
    { cwd: "/proj", platform: "android", sourceChoice: "branch", branch: "release" },
  );
  expect(result.source.githubConnected).toBe(true);
  expect(result.source.branches).toEqual(["main", "release"]);
  expect(result.status).toBe("ready");
  if (result.status !== "ready") return;
  expect(result.steps[0]?.id).toBe("checkout");
});

test("falls back to app.json when the Expo config cannot be evaluated", async () => {
  const result = await inspectRelease(
    fakeEnv({
      expoConfig: "Expo config failed to evaluate",
      files: nativeFiles,
      existing: readyExisting,
    }),
    { cwd: "/proj", platform: "android", sourceChoice: "current-tree" },
  );
  const identity = result.prerequisites.find((item) => item.id === "app-identity");
  expect(identity?.status).toBe("satisfied");
  expect(identity?.detail).toContain("net.example.app");
});

test("runs the vendored fastlane and threads its environment into the upload command", async () => {
  const root = "/opt/amble/fastlane";
  const executable =
    process.platform === "win32" ? `${root}/bin/fastlane.bat` : `${root}/bin/fastlane`;
  const ruby = process.platform === "win32" ? `${root}/ruby/bin/ruby.exe` : `${root}/ruby/bin/ruby`;
  const base = fakeEnv({
    files: nativeFiles,
    existing: [...readyExisting, executable, ruby],
    env: { ANDROID_HOME: "/sdk", PATH: "/usr/bin", AMBLE_TOOLCHAIN_DIR: root },
  });
  const probes: { command: string; env?: Record<string, string> }[] = [];
  const env: StoreReleaseEnvironment = {
    ...base,
    run(command, args, cwd, envOverlay) {
      if (command === executable) {
        probes.push({ command, env: envOverlay });
        return Promise.resolve({ ok: true, stdout: "fastlane 2.238.0", stderr: "" });
      }
      return base.run(command, args, cwd, envOverlay);
    },
  };

  const { plan } = await planReleaseFromEnvironment(env, {
    cwd: "/proj",
    platform: "android",
    sourceChoice: "current-tree",
  });
  if (plan.status !== "ready") throw new Error(`expected a ready plan, got ${plan.status}`);

  const upload = plan.steps[plan.steps.length - 1].commands[0];
  expect(upload.command).toBe(executable);
  expect(upload.env.GEM_HOME).toBe(`${root}/gems`);
  expect(upload.env.SUPPLY_JSON_KEY).toBe("/proj/.amble/store/play-service-account.json");
  // The vendored copy is installed because its file is there: no Ruby start-up just to ask.
  expect(probes).toHaveLength(0);
});

test("explicit Expo config evaluation does not hold up independent setup probes", async () => {
  const base = fakeEnv({ files: nativeFiles, existing: readyExisting });
  let finishExpo!: (value: { ok: boolean; stdout: string; stderr: string }) => void;
  const expoPending = new Promise<{ ok: boolean; stdout: string; stderr: string }>((resolve) => {
    finishExpo = resolve;
  });
  const started: string[] = [];
  const env: StoreReleaseEnvironment = {
    ...base,
    run(command, args, cwd, overlay) {
      started.push(command);
      return command === "npx" ? expoPending : base.run(command, args, cwd, overlay);
    },
  };
  const inspection = planReleaseFromEnvironment(
    env,
    {
      cwd: "/proj",
      platform: "android",
      sourceChoice: "current-tree",
    },
    { allowProjectCode: true },
  );
  expect(started).toContain("npx");
  expect(started).toContain("fastlane");
  expect(started).toContain("java");
  finishExpo({ ok: false, stdout: "", stderr: "expo unavailable" });
  await inspection;
});
