import { expect, test } from "vitest";
import {
  resolveActionExecutionContext,
  resolveActionUnmetRequirements,
} from "./action-readiness.js";
import { getFastlaneAction, listFastlaneActions } from "./fastlane-actions.js";
import { RELEASE_TOOL_REQUIREMENTS } from "./requirement-messages.js";
import { PROBE_TIMEOUT_MS, type StoreReleaseEnvironment } from "./inspect.js";

/** A project with only the files a test names; everything else is absent. */
function environment(options: {
  files?: Record<string, string>;
  existing?: string[];
  stdout?: string;
  platform?: NodeJS.Platform;
}): StoreReleaseEnvironment {
  const files = new Map(Object.entries(options.files ?? {}));
  const existing = new Set(options.existing ?? []);
  return {
    async run() {
      return { ok: true, stdout: options.stdout ?? "", stderr: "" };
    },
    readTextFile: (path) => files.get(path) ?? null,
    exists: (path) => existing.has(path),
    env: {},
    join: (...parts) => parts.join("/"),
    ...(options.platform ? { platform: options.platform } : {}),
  };
}

const ANDROID_PROJECT = {
  files: {
    "/proj/app.json": JSON.stringify({ expo: { android: { package: "net.example.app" } } }),
  },
  existing: [
    "/proj/android",
    "/proj/android/gradlew",
    "/proj/android/app/build/outputs/bundle/release/app-release.aab",
    "/proj/.amble/store/play-service-account.json",
  ],
};

test("static agent readiness skips host/device probes while retaining unmet inputs", async () => {
  let probes = 0;
  const env = environment(ANDROID_PROJECT);
  env.run = async () => {
    probes++;
    throw new Error("A static catalog must not start host tools");
  };
  const unmet = await resolveActionUnmetRequirements(env, "/proj", { probeHostTools: false });
  expect(probes).toBe(0);
  expect(unmet["android.screengrab"]).toContain("Screengrabfile");
  expect(unmet["android.supply"]).toBeUndefined();
});

test("reads the static Expo identity without executing a project command", async () => {
  const commands: Array<{ command: string; args: string[] }> = [];
  const base = environment(ANDROID_PROJECT);
  const counting: StoreReleaseEnvironment = {
    ...base,
    async run(command, args) {
      commands.push({ command, args });
      return base.run(command, args);
    },
  };

  await resolveActionUnmetRequirements(counting, "/proj");

  const expoConfig = commands.filter(
    ({ command, args }) => command === "npx" && args.includes("config"),
  );
  expect(expoConfig).toHaveLength(0);
});

test("catalog configuration evaluation requires one-shot explicit consent", async () => {
  const commands: string[] = [];
  const base = environment({
    ...ANDROID_PROJECT,
    existing: [...ANDROID_PROJECT.existing, "/proj/app.config.js"],
    stdout: ANDROID_PROJECT.files["/proj/app.json"],
  });
  const env: StoreReleaseEnvironment = {
    ...base,
    async run(command, ...args) {
      commands.push(command);
      return base.run(command, ...args);
    },
  };
  expect((await resolveActionUnmetRequirements(env, "/proj"))["android.supply"]).toContain(
    "Open Release tools in an updated Amble client",
  );
  expect(commands).not.toContain("npx");
  expect(
    (await resolveActionUnmetRequirements(env, "/proj", { allowProjectCode: true }))[
      "android.supply"
    ],
  ).toBeUndefined();
  expect(commands.filter((command) => command === "npx")).toHaveLength(1);
  await resolveActionUnmetRequirements(env, "/proj");
  expect(commands.filter((command) => command === "npx")).toHaveLength(1);
});

test("every read-only probe carries its own short timeout", async () => {
  const timeouts: Array<number | undefined> = [];
  const base = environment({
    ...ANDROID_PROJECT,
    existing: [...ANDROID_PROJECT.existing, "/proj/fastlane/screenshots"],
  });
  const observed: StoreReleaseEnvironment = {
    ...base,
    async run(command, args, cwd, envOverlay, timeoutMs) {
      timeouts.push(timeoutMs);
      return base.run(command, args, cwd, envOverlay);
    },
  };

  await resolveActionUnmetRequirements(observed, "/proj");

  expect(timeouts.length).toBeGreaterThan(0);
  for (const timeoutMs of timeouts) {
    expect(timeoutMs).toBe(PROBE_TIMEOUT_MS);
  }
});

test("reports nothing for an Android project that has every upload input", async () => {
  const unmet = await resolveActionUnmetRequirements(environment(ANDROID_PROJECT), "/proj");
  expect(unmet["android.supply"]).toBeUndefined();
  expect(unmet["android.track_version_codes"]).toBeUndefined();
  expect(unmet["android.validate_credentials"]).toBeUndefined();
});

test("names the identity first, because the host refuses every action without one", async () => {
  const unmet = await resolveActionUnmetRequirements(
    environment({ existing: ["/proj/android"] }),
    "/proj",
  );
  expect(unmet["android.supply"]).toMatch(/no bundle identifier or package name/);
  expect(unmet["screenshots.frame"]).toMatch(/Capture screenshots first/);
});

test("names the missing store credential before the missing build", async () => {
  const unmet = await resolveActionUnmetRequirements(
    environment({
      files: ANDROID_PROJECT.files,
      existing: ["/proj/android", "/proj/android/app/build/outputs/bundle/release/app-release.aab"],
    }),
    "/proj",
  );
  expect(unmet["android.supply"]).toMatch(/Google Play service-account key/);
});

test("names the missing build when the credential is saved", async () => {
  const unmet = await resolveActionUnmetRequirements(
    environment({
      files: ANDROID_PROJECT.files,
      existing: ["/proj/android", "/proj/.amble/store/play-service-account.json"],
    }),
    "/proj",
  );
  expect(unmet["android.supply"]).toMatch(/No signed Android bundle/);
});

test("names the missing native Android project for screengrab", async () => {
  const unmet = await resolveActionUnmetRequirements(
    environment({
      files: ANDROID_PROJECT.files,
      existing: ["/proj/.amble/store/play-service-account.json"],
    }),
    "/proj",
  );
  expect(unmet["android.screengrab"]).toMatch(/native Android project/);
});

test("names the match password separately from the certificates repository", async () => {
  const files = {
    ...ANDROID_PROJECT.files,
    "/proj/.amble/store/signing-repo.json": JSON.stringify({
      url: "git@example.com:certs.git",
      branch: "main",
    }),
  };
  const unmet = await resolveActionUnmetRequirements(
    environment({ platform: "darwin", files, existing: [...ANDROID_PROJECT.existing] }),
    "/proj",
  );
  expect(unmet["ios.match"]).toMatch(/match password/);
});

test("says nothing is missing once both match credentials are saved", async () => {
  const files = {
    "/proj/app.json": JSON.stringify({ expo: { ios: { bundleIdentifier: "net.example.app" } } }),
    "/proj/.amble/store/signing-repo.json": JSON.stringify({
      url: "git@example.com:certs.git",
      branch: "main",
    }),
    "/proj/.amble/store/match-password": "hunter2",
    "/proj/.amble/store/asc-api-key.json": "{}",
  };
  const unmet = await resolveActionUnmetRequirements(
    environment({
      platform: "darwin",
      files,
      existing: [
        "/proj/build/app.ipa",
        "/proj/.amble/store/play-service-account.json",
        "/proj/.amble/store/asc-api-key.json",
        "/proj/.amble/store/match-password",
      ],
    }),
    "/proj",
  );
  expect(unmet["ios.match"]).toBeUndefined();
  expect(unmet["ios.deliver"]).toBeUndefined();
});

test("reports provable screenshot setup without claiming a test target is missing", async () => {
  const unmet = await resolveActionUnmetRequirements(environment(ANDROID_PROJECT), "/proj");
  expect(unmet["ios.snapshot"]).toMatch(/Mac|native iOS|Snapfile/);
  expect(unmet["android.screengrab"]).toMatch(/Screengrabfile/);
  expect(unmet["screenshots.frame"]).toMatch(/Capture screenshots first/);
});

test("says on every action that a project with its own lanes cannot run them", async () => {
  let probes = 0;
  const env = environment({
    ...ANDROID_PROJECT,
    existing: [...ANDROID_PROJECT.existing, "/proj/fastlane/Fastfile"],
  });
  env.run = async () => {
    probes++;
    return { ok: true, stdout: "", stderr: "" };
  };
  const unmet = await resolveActionUnmetRequirements(env, "/proj");
  expect(Object.keys(unmet)).toHaveLength(listFastlaneActions().length);
  expect(new Set(Object.values(unmet))).toEqual(new Set([RELEASE_TOOL_REQUIREMENTS.projectLane]));
  // fastlane must never start inside a project that ships lanes.
  expect(probes).toBe(0);
});

test("says on every action that fastlane is missing", async () => {
  const env = environment(ANDROID_PROJECT);
  env.run = async () => ({ ok: false, stdout: "", stderr: "", errorCode: "ENOENT" });
  const unmet = await resolveActionUnmetRequirements(env, "/proj");
  expect(unmet["android.supply"]).toBe(RELEASE_TOOL_REQUIREMENTS.fastlaneMissing);
  expect(unmet["screenshots.frame"]).toBe(RELEASE_TOOL_REQUIREMENTS.fastlaneMissing);
});

test.each(["win32", "linux"] as const)(
  "keychain signing waits for a Mac on %s, in the list and at run time",
  async (platform) => {
    const env = environment({ ...ANDROID_PROJECT, platform });
    const unmet = await resolveActionUnmetRequirements(env, "/proj");
    expect(unmet["ios.cert"]).toBe(RELEASE_TOOL_REQUIREMENTS.macSigning);
    expect(unmet["ios.match"]).toBe(RELEASE_TOOL_REQUIREMENTS.macSigning);
    expect(unmet["ios.sigh"]).not.toBe(RELEASE_TOOL_REQUIREMENTS.macSigning);
    await expect(
      resolveActionExecutionContext(env, "/proj", getFastlaneAction("ios.cert"), {}),
    ).rejects.toMatchObject({ hint: RELEASE_TOOL_REQUIREMENTS.macSigning });
  },
);
