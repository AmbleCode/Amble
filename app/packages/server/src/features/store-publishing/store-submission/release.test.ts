import { expect, test } from "vitest";
import { planRelease, type ReleasePlanFacts } from "./release.js";

const facts: ReleasePlanFacts = {
  platform: "android",
  source: {
    choice: "current-tree",
    branch: "main",
    requestedBranch: null,
    remote: "origin",
    dirty: false,
    unpushed: 0,
  },
  build: {
    prebuildRequired: false,
    androidToolchainReady: true,
    signingReady: true,
    bumpAndroidVersion: false,
    iosProjectExists: true,
    iosToolchainReady: true,
    bumpIosBuildNumber: false,
  },
  submission: {
    platform: "android",
    appIdentifier: "net.example.app",
    artifactPath: "/builds/app.aab",
    artifactExists: true,
    fastlaneInstalled: true,
    credentialsPath: "/secrets/play.json",
    hostPlatform: "win32",
  },
};

test("builds and submits the current tree without a push step", () => {
  const plan = planRelease(facts);
  expect(plan.status).toBe("ready");
  if (plan.status !== "ready") return;
  expect(plan.steps.map((step) => step.id)).toEqual(["build", "submit"]);
  expect(plan.confirmLabel).toBe("Make release");
});

test("builds and submits when no artifact exists yet", () => {
  const plan = planRelease({
    ...facts,
    submission: { ...facts.submission, artifactExists: false },
  });
  expect(plan.status).toBe("ready");
  if (plan.status !== "ready") return;
  expect(plan.steps.map((step) => step.id)).toEqual(["build", "submit"]);
});

test("pushes uncommitted work before building", () => {
  const plan = planRelease({
    ...facts,
    source: {
      choice: "push-uncommitted",
      branch: "main",
      remote: "origin",
      dirty: true,
      unpushed: 0,
    },
  });
  expect(plan.status).toBe("ready");
  if (plan.status !== "ready") return;
  expect(plan.steps[0]?.id).toBe("push");
  expect(plan.steps[0]?.commands.map((command) => command.args[0])).toEqual([
    "add",
    "commit",
    "push",
  ]);
});

test("skips the push step when there is nothing to push", () => {
  const plan = planRelease({
    ...facts,
    source: {
      choice: "push-uncommitted",
      branch: "main",
      remote: "origin",
      dirty: false,
      unpushed: 0,
    },
  });
  expect(plan.status).toBe("ready");
  if (plan.status !== "ready") return;
  expect(plan.steps.some((step) => step.id === "push")).toBe(false);
});

test("refuses to push a project that is not on a branch", () => {
  const plan = planRelease({
    ...facts,
    source: { choice: "push-uncommitted", branch: null, remote: null, dirty: true, unpushed: 0 },
  });
  expect(plan.status).toBe("manual");
  if (plan.status !== "manual") return;
  expect(plan.reason).toContain("not connected to git");
});

test("refuses to push a project with no git remote", () => {
  const plan = planRelease({
    ...facts,
    source: { choice: "push-uncommitted", branch: "main", remote: null, dirty: true, unpushed: 0 },
  });
  expect(plan.status).toBe("manual");
  if (plan.status !== "manual") return;
  expect(plan.reason).toContain("no git remote");
});

test("adds a prepare step when the native project is missing", () => {
  const plan = planRelease({
    ...facts,
    build: { ...facts.build, prebuildRequired: true },
  });
  expect(plan.status).toBe("ready");
  if (plan.status !== "ready") return;
  expect(plan.steps.filter((step) => step.id === "build")).toHaveLength(2);
  expect(plan.steps[0]?.commands[0]?.args).toContain("prebuild");
});

test("never stages the host-local credential directory", () => {
  const plan = planRelease({
    ...facts,
    source: {
      choice: "push-uncommitted",
      branch: "main",
      remote: "origin",
      dirty: true,
      unpushed: 0,
    },
  });
  expect(plan.status).toBe("ready");
  if (plan.status !== "ready") return;
  const addCommand = plan.steps[0]?.commands[0];
  expect(addCommand?.args).toContain(":(exclude).amble");
  expect(addCommand?.args).toContain(":(exclude).lyre");
});

test("runs the Gradle wrapper through Java on Windows", () => {
  const plan = planRelease({
    ...facts,
    submission: { ...facts.submission, hostPlatform: "win32" },
  });
  expect(plan.status).toBe("ready");
  if (plan.status !== "ready") return;
  const gradle = plan.steps.flatMap((step) => step.commands).find((c) => c.cwd === "android");
  expect(gradle?.command).toBe("java");
  expect(gradle?.args).toEqual([
    "-classpath",
    "gradle/wrapper/gradle-wrapper.jar",
    "org.gradle.wrapper.GradleWrapperMain",
    "bundleRelease",
  ]);
});

test("uses the project Gradle wrapper on other platforms", () => {
  const plan = planRelease({
    ...facts,
    submission: { ...facts.submission, hostPlatform: "darwin" },
  });
  expect(plan.status).toBe("ready");
  if (plan.status !== "ready") return;
  const gradle = plan.steps.flatMap((step) => step.commands).find((c) => c.cwd === "android");
  expect(gradle?.command).toBe("./gradlew");
  expect(gradle?.args).toEqual(["bundleRelease"]);
});

test("refuses to build without Android release signing", () => {
  const plan = planRelease({ ...facts, build: { ...facts.build, signingReady: false } });
  expect(plan.status).toBe("manual");
  if (plan.status !== "manual") return;
  expect(plan.reason).toContain("signing");
});

test("bumps the Android version before building when app.json is present", () => {
  const plan = planRelease({ ...facts, build: { ...facts.build, bumpAndroidVersion: true } });
  expect(plan.status).toBe("ready");
  if (plan.status !== "ready") return;
  const bump = plan.steps.flatMap((step) => step.commands).find((c) => c.command === "node");
  expect(bump?.args[0]).toBe("-e");
  expect(bump?.args[1]).toContain("versionCode");
});

test("runs the project-declared version bump instead of the app.json default", () => {
  const plan = planRelease({
    ...facts,
    build: {
      ...facts.build,
      bumpAndroidVersion: true,
      versionBumpCommand: { command: "node", args: ["scripts/bump.mjs"], env: {} },
    },
  });
  expect(plan.status).toBe("ready");
  if (plan.status !== "ready") return;
  const nodeCommands = plan.steps
    .flatMap((step) => step.commands)
    .filter((c) => c.command === "node");
  expect(nodeCommands).toHaveLength(1);
  expect(nodeCommands[0]?.args).toEqual(["scripts/bump.mjs"]);
});

test("surfaces a submission blocker before any step runs", () => {
  const plan = planRelease({
    ...facts,
    submission: { ...facts.submission, credentialsPath: null },
  });
  expect(plan.status).toBe("manual");
  if (plan.status !== "manual") return;
  expect(plan.reason).toContain("credentials");
});

test("requires a branch when releasing from a branch", () => {
  const plan = planRelease({
    ...facts,
    source: { ...facts.source, choice: "branch", requestedBranch: null },
  });
  expect(plan.status).toBe("manual");
  if (plan.status !== "manual") return;
  expect(plan.reason).toContain("No branch");
});

test("refuses to switch branches with uncommitted changes", () => {
  const plan = planRelease({
    ...facts,
    source: { ...facts.source, choice: "branch", requestedBranch: "release", dirty: true },
  });
  expect(plan.status).toBe("manual");
  if (plan.status !== "manual") return;
  expect(plan.reason).toContain("uncommitted");
});

test("checks out the chosen branch before building", () => {
  const plan = planRelease({
    ...facts,
    source: { ...facts.source, choice: "branch", branch: "main", requestedBranch: "release" },
  });
  expect(plan.status).toBe("ready");
  if (plan.status !== "ready") return;
  expect(plan.steps[0]?.id).toBe("checkout");
  expect(plan.steps[0]?.commands[0]?.args).toEqual(["checkout", "release"]);
});

test("skips checkout when the chosen branch is already checked out", () => {
  const plan = planRelease({
    ...facts,
    source: { ...facts.source, choice: "branch", branch: "release", requestedBranch: "release" },
  });
  expect(plan.status).toBe("ready");
  if (plan.status !== "ready") return;
  expect(plan.steps.some((step) => step.id === "checkout")).toBe(false);
});

function iosFacts(overrides: Partial<ReleasePlanFacts> = {}): ReleasePlanFacts {
  return {
    ...facts,
    platform: "ios",
    build: { ...facts.build, prebuildRequired: false },
    submission: {
      ...facts.submission,
      platform: "ios",
      artifactPath: "/builds/app.ipa",
      credentialsPath: "/secrets/asc-key.json",
      hostPlatform: "darwin",
    },
    ...overrides,
  };
}

test("builds and uploads an iOS release on a Mac", () => {
  const plan = planRelease(iosFacts());
  expect(plan.status).toBe("ready");
  if (plan.status !== "ready") return;
  expect(plan.steps.map((step) => step.id)).toEqual(["build", "submit"]);
  const build = plan.steps.flatMap((step) => step.commands)[0];
  expect(build?.args).toContain("build_app");
  expect(build?.env.GYM_XCARGS).toBe("-allowProvisioningUpdates");
  const submit = plan.steps[plan.steps.length - 1]?.commands[0];
  expect(submit?.args[0]).toBe("deliver");
});

test("generates the iOS project before building when it is missing", () => {
  const plan = planRelease(iosFacts({ build: { ...facts.build, prebuildRequired: true } }));
  expect(plan.status).toBe("ready");
  if (plan.status !== "ready") return;
  expect(plan.steps.filter((step) => step.id === "build")).toHaveLength(2);
  expect(plan.steps[0]?.commands[0]?.args).toContain("ios");
});

test("bumps the iOS build number before building when app.json is present", () => {
  const plan = planRelease(iosFacts({ build: { ...facts.build, bumpIosBuildNumber: true } }));
  expect(plan.status).toBe("ready");
  if (plan.status !== "ready") return;
  const bump = plan.steps.flatMap((step) => step.commands).find((c) => c.command === "node");
  expect(bump?.args[1]).toContain("buildNumber");
});

test("refuses an iOS release on a non-Mac host", () => {
  const plan = planRelease(
    iosFacts({ submission: { ...facts.submission, platform: "ios", hostPlatform: "linux" } }),
  );
  expect(plan.status).toBe("manual");
  if (plan.status !== "manual") return;
  expect(plan.reason).toContain("Mac");
});

test("refuses an iOS release without Xcode", () => {
  const plan = planRelease(iosFacts({ build: { ...facts.build, iosToolchainReady: false } }));
  expect(plan.status).toBe("manual");
  if (plan.status !== "manual") return;
  expect(plan.reason).toContain("Xcode");
});

test("does not stage or commit while merge conflicts are unresolved", () => {
  const source = { ...facts.source, choice: "push-uncommitted" as const, dirty: true };
  const plan = planRelease({ ...facts, source: { ...source, conflicted: true } });
  expect(plan).toMatchObject({
    status: "manual",
    reason: "Resolve merge conflicts before committing.",
  });
});
