import { buildIosBuildCommand } from "./commands.js";
import { STORE_SUBMISSION_DOC } from "./errors.js";
import { planStoreSubmission } from "./plan.js";
import type { StorePlatform, StoreSubmissionCommand, StoreSubmissionFacts } from "./types.js";
import { STORE_GIT_EXCLUDES } from "./store-paths.js";

export type ReleaseSourceChoice = "push-uncommitted" | "current-tree" | "branch";

export interface ReleaseSourceFacts {
  choice: ReleaseSourceChoice;
  /** The branch currently checked out, when the project is a git repository. */
  branch: string | null;
  /** The branch to release from when `choice` is `branch`. */
  requestedBranch: string | null;
  remote: string | null;
  dirty: boolean;
  unpushed: number;
  /** Unresolved merge conflicts anywhere in the checkout. */
  conflicted?: boolean;
}

export interface ReleaseBuildFacts {
  prebuildRequired: boolean;
  androidToolchainReady: boolean;
  signingReady: boolean;
  bumpAndroidVersion: boolean;
  /** A project-declared bump; when present it takes precedence over the app.json default. */
  versionBumpCommand?: StoreSubmissionCommand | null;
  /** An Android release waits while a version command needs the Owner (ADR-0324). */
  versionBumpBlocker?: { reason: string; nextStep: string } | null;
  /** The native iOS project is already generated. */
  iosProjectExists: boolean;
  /** Xcode and its command line tools are available to build and sign. */
  iosToolchainReady: boolean;
  /** Bump expo.ios.buildNumber so App Store Connect accepts a repeat upload. */
  bumpIosBuildNumber: boolean;
}

export interface ReleasePlanFacts {
  platform: StorePlatform;
  source: ReleaseSourceFacts;
  build: ReleaseBuildFacts;
  submission: StoreSubmissionFacts;
}

export interface ReleaseStep {
  id: "push" | "checkout" | "build" | "submit";
  title: string;
  detail: string;
  commands: StoreSubmissionCommand[];
}

export type ReleasePlan =
  | {
      status: "ready";
      platform: StorePlatform;
      steps: ReleaseStep[];
      confirmLabel: string;
    }
  | {
      status: "manual";
      platform: StorePlatform;
      reason: string;
      nextStep: string;
    };

const RELEASE_COMMIT_MESSAGE = "Publish from Amble";

// Bumps expo.android.versionCode in app.json so the store accepts the upload.
// Play rejects a version code it has already seen.
const ANDROID_VERSION_BUMP_SCRIPT = [
  "const fs=require('fs');",
  "const j=JSON.parse(fs.readFileSync('app.json','utf8'));",
  "j.expo=j.expo||{};j.expo.android=j.expo.android||{};",
  "j.expo.android.versionCode=(j.expo.android.versionCode||0)+1;",
  "fs.writeFileSync('app.json',JSON.stringify(j,null,2)+'\\n');",
].join("");

function gitCommand(args: string[], cwd?: string): StoreSubmissionCommand {
  return { command: "git", args, env: {}, ...(cwd ? { cwd } : {}) };
}

function manual(platform: StorePlatform, reason: string, nextStep: string): ReleasePlan {
  return { status: "manual", platform, reason, nextStep };
}

/** Legacy `push-uncommitted` flow. The client no longer offers it. */
function pushStep(source: ReleaseSourceFacts): ReleaseStep | null {
  if (source.choice !== "push-uncommitted" || (!source.dirty && source.unpushed === 0)) {
    return null;
  }
  return {
    id: "push",
    title: "Push your work first",
    detail:
      "Stages, commits and pushes your current changes so the release points at a commit on the server.",
    commands: [
      // `.amble/` (and `.lyre/` from earlier builds) holds the host-local store credentials. Never stage it.
      gitCommand(["add", "-A", "--", ".", ...STORE_GIT_EXCLUDES]),
      gitCommand(["commit", "-m", RELEASE_COMMIT_MESSAGE]),
      // Publish the branch even when it has no upstream yet.
      gitCommand(["push", "--set-upstream", source.remote ?? "origin", "HEAD"]),
    ],
  };
}

/** Release from a chosen branch: switch to it, then build its committed state. */
function branchStep(source: ReleaseSourceFacts): ReleaseStep | null {
  if (source.choice !== "branch") return null;
  if (!source.requestedBranch || source.requestedBranch === source.branch) return null;
  return {
    id: "checkout",
    title: `Check out ${source.requestedBranch}`,
    detail: `Switches the project to ${source.requestedBranch} before building.`,
    commands: [gitCommand(["checkout", source.requestedBranch])],
  };
}

function androidVersionBumpStep(): ReleaseStep {
  return {
    id: "build",
    title: "Bump the Android version",
    detail: "Increases the version code so the store accepts this release.",
    commands: [{ command: "node", args: ["-e", ANDROID_VERSION_BUMP_SCRIPT], env: {} }],
  };
}

/**
 * A project whose version code lives outside app.json (a dynamic Expo config,
 * or a version file) declares its own bump. The host only runs what the project
 * declares; it never infers the file.
 */
function declaredVersionBumpStep(command: StoreSubmissionCommand): ReleaseStep {
  return {
    id: "build",
    title: "Bump the Android version",
    detail: "Runs the project's declared version bump so the store accepts this release.",
    commands: [command],
  };
}

// Bumps expo.ios.buildNumber in app.json. App Store Connect rejects a CFBundleVersion
// it has already seen for the version.
const IOS_BUILD_NUMBER_BUMP_SCRIPT = [
  "const fs=require('fs');",
  "const j=JSON.parse(fs.readFileSync('app.json','utf8'));",
  "j.expo=j.expo||{};j.expo.ios=j.expo.ios||{};",
  "const n=parseInt(j.expo.ios.buildNumber,10);",
  "j.expo.ios.buildNumber=String((Number.isFinite(n)&&n>0?n:0)+1);",
  "fs.writeFileSync('app.json',JSON.stringify(j,null,2)+'\\n');",
].join("");

function iosBuildNumberBumpStep(): ReleaseStep {
  return {
    id: "build",
    title: "Bump the iOS build number",
    detail: "Increases the build number so App Store Connect accepts this release.",
    commands: [{ command: "node", args: ["-e", IOS_BUILD_NUMBER_BUMP_SCRIPT], env: {} }],
  };
}

/**
 * iOS builds with fastlane's `build_app` (gym), which archives and exports the
 * App Store `.ipa`. Signing uses Xcode's automatic signing via
 * `-allowProvisioningUpdates`; the App Store Connect key is only used for the
 * upload. The native project is generated from the app config when missing.
 */
function iosBuildSteps(build: ReleaseBuildFacts, submission: StoreSubmissionFacts): ReleaseStep[] {
  const steps: ReleaseStep[] = [];
  if (build.prebuildRequired) {
    steps.push({
      id: "build",
      title: "Prepare the iOS project",
      detail: "Generates the native iOS project from your app configuration.",
      commands: [{ command: "npx", args: ["expo", "prebuild", "--platform", "ios"], env: {} }],
    });
  }
  steps.push({
    id: "build",
    title: "Build a signed iOS release",
    detail: "Archives the app and exports the App Store .ipa with automatic signing.",
    commands: [
      buildIosBuildCommand({
        fastlaneCommand: submission.fastlaneCommand,
        fastlaneEnv: submission.fastlaneEnv,
      }),
    ],
  });
  return steps;
}

function androidBuildSteps(build: ReleaseBuildFacts, hostPlatform: string): ReleaseStep[] {
  const steps: ReleaseStep[] = [];
  if (build.prebuildRequired) {
    steps.push({
      id: "build",
      title: "Prepare the Android project",
      detail: "Generates the native Android project from your app configuration.",
      commands: [{ command: "npx", args: ["expo", "prebuild", "--platform", "android"], env: {} }],
    });
  }
  steps.push({
    id: "build",
    title: "Build a signed Android release",
    detail: "Compiles the release App Bundle that Google Play will receive.",
    commands: [
      hostPlatform === "win32"
        ? {
            // The generated wrapper is a batch script; run the same wrapper main
            // class with Java so Windows needs no shell to launch it.
            command: "java",
            args: [
              "-classpath",
              "gradle/wrapper/gradle-wrapper.jar",
              "org.gradle.wrapper.GradleWrapperMain",
              "bundleRelease",
            ],
            env: {},
            cwd: "android",
          }
        : { command: "./gradlew", args: ["bundleRelease"], env: {}, cwd: "android" },
    ],
  });
  return steps;
}

/** A platform build requirement that blocks the release before any step runs. */
function platformBlocker(facts: ReleasePlanFacts): ReleasePlan | null {
  const { platform, build, submission } = facts;
  if (platform === "android") {
    if (!build.androidToolchainReady) {
      return manual(
        platform,
        "The Android build tools are not available on this computer.",
        "Install a JDK and the Android SDK, then try again.",
      );
    }
    if (!build.signingReady) {
      return manual(
        platform,
        "This project has no Android release signing set up, so the build would not be uploadable.",
        `Connect your Android upload keystore first. See ${STORE_SUBMISSION_DOC}.`,
      );
    }
    return null;
  }
  if (submission.hostPlatform !== "darwin") {
    return manual(
      platform,
      "iOS builds must be signed and uploaded from a Mac.",
      `Run Amble on a Mac to build and upload this app. See ${STORE_SUBMISSION_DOC}.`,
    );
  }
  if (!build.iosToolchainReady) {
    return manual(
      platform,
      "Xcode is not available on this Mac.",
      "Install Xcode and its command line tools, open it once, then try again.",
    );
  }
  return null;
}

/** Why the chosen source state cannot be released, or null. */
function sourceBlocker({ platform, source }: ReleasePlanFacts): ReleasePlan | null {
  if (source.choice === "push-uncommitted" && !source.branch) {
    return manual(
      platform,
      "This project is not connected to git, so its changes cannot be pushed.",
      "Choose to publish the current tree, or connect the project to git first.",
    );
  }
  if (source.choice === "push-uncommitted" && !source.remote) {
    return manual(
      platform,
      "This project has no git remote to push to.",
      "Connect the project to a remote, or choose to publish the current tree.",
    );
  }
  // Staging a conflicted file marks it resolved, conflict markers included.
  if (source.choice === "push-uncommitted" && source.conflicted) {
    return manual(
      platform,
      "Resolve merge conflicts before committing.",
      "Resolve the conflicts, or finish or abort the merge or rebase, then try again.",
    );
  }
  if (source.choice === "branch") {
    if (!source.requestedBranch) {
      return manual(
        platform,
        "No branch was chosen for this release.",
        "Pick a branch to release from, then try again.",
      );
    }
    if (source.dirty) {
      return manual(
        platform,
        "This project has uncommitted changes, so Amble will not switch branches.",
        "Commit your changes, or release the current tree instead.",
      );
    }
  }
  return null;
}

/**
 * Plan a full release from the chosen source state. The source choice is honored
 * first, then the platform build, then submission. Any unmet requirement returns
 * one plain-language reason and the next step so the wizard never shows a dead end.
 */
export function planRelease(facts: ReleasePlanFacts): ReleasePlan {
  const { platform, source, build, submission } = facts;

  const blocker = sourceBlocker(facts) ?? platformBlocker(facts);
  if (blocker) return blocker;

  // The build step runs before submission, so the artifact is not required to
  // exist at plan time; identity, fastlane and credentials still fail closed.
  const submissionPlan = planStoreSubmission(submission, { requireArtifact: false });
  if (submissionPlan.status === "manual") {
    return manual(platform, submissionPlan.reason, submissionPlan.nextStep);
  }
  if (platform === "android" && build.versionBumpBlocker) {
    return manual(platform, build.versionBumpBlocker.reason, build.versionBumpBlocker.nextStep);
  }

  const steps: ReleaseStep[] = [];
  // Switch branches before the version bump so the bump lands on the released branch.
  const checkout = branchStep(source);
  if (checkout) steps.push(checkout);
  // Bump before pushing so the release commit and the built artifact agree.
  if (platform === "android") {
    if (build.versionBumpCommand) steps.push(declaredVersionBumpStep(build.versionBumpCommand));
    else if (build.bumpAndroidVersion) steps.push(androidVersionBumpStep());
  } else if (build.bumpIosBuildNumber) {
    steps.push(iosBuildNumberBumpStep());
  }
  const push = pushStep(source);
  if (push) steps.push(push);
  steps.push(
    ...(platform === "android"
      ? androidBuildSteps(build, submission.hostPlatform)
      : iosBuildSteps(build, submission)),
  );
  steps.push({
    id: "submit",
    title: platform === "android" ? "Upload to Google Play" : "Upload to App Store Connect",
    detail: submissionPlan.summary,
    commands: [submissionPlan.command],
  });

  return { status: "ready", platform, steps, confirmLabel: "Make release" };
}
