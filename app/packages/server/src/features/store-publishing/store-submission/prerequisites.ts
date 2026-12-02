import type { ReleasePrerequisite, StorePlatform } from "@getpaseo/protocol/store-submission";
import { STORE_SUBMISSION_DOC } from "./errors.js";
import { getInstallRecipe, type StoreInstallRecipeId } from "./install.js";

/** Everything the checklist needs. Pure input so the builder is unit-testable. */
export interface ReleasePrerequisiteFacts {
  platform: StorePlatform;
  sourceChoice: "push-uncommitted" | "current-tree" | "branch";
  branch: string | null;
  remote: string | null;
  appIdentifier: string | null;
  fastlaneInstalled: boolean;
  rubyInstalled: boolean;
  homebrewInstalled: boolean;
  credentialsPath: string | null;
  hostPlatform: NodeJS.Platform;
  androidProjectExists: boolean;
  androidToolchainReady: boolean;
  signingReady: boolean;
  iosProjectExists: boolean;
  iosToolchainReady: boolean;
}

const FASTLANE_INSTALL_URL = "https://docs.fastlane.tools/#installing-fastlane";
const PLAY_SETUP_URL = "https://docs.fastlane.tools/actions/supply/#setting-up-supply";
const APPLE_KEYS_URL = "https://docs.fastlane.tools/app-store-connect-api/";
const ANDROID_SDK_URL = "https://docs.expo.dev/workflow/android-studio-emulator/";

const CREDENTIAL_FILE = {
  android: "play-service-account.json",
  ios: "asc-api-key.json",
} as const;

const CREDENTIAL_ENV = {
  android: "SUPPLY_JSON_KEY",
  ios: "ASC_API_KEY_PATH",
} as const;

function storeLabel(platform: StorePlatform): string {
  return platform === "android" ? "Google Play" : "App Store Connect";
}

/**
 * Prefer a one-tap install only where the host has the right package manager.
 * Everything else is shown as a command to copy, so the wizard never offers an
 * install it cannot complete.
 */
function fastlaneInstallRecipe(facts: ReleasePrerequisiteFacts): StoreInstallRecipeId | null {
  if (facts.hostPlatform === "darwin" && facts.homebrewInstalled) return "fastlane-brew";
  if (facts.rubyInstalled) return "fastlane-gem";
  return null;
}

function fastlanePrerequisite(facts: ReleasePrerequisiteFacts): ReleasePrerequisite {
  if (facts.fastlaneInstalled) {
    return {
      id: "fastlane",
      label: "fastlane",
      status: "satisfied",
      detail: "The upload tool, fastlane, is installed on this computer.",
      fix: null,
      docUrl: FASTLANE_INSTALL_URL,
      install: null,
    };
  }
  const recipeId = fastlaneInstallRecipe(facts);
  const recipe = recipeId ? getInstallRecipe(recipeId) : null;
  const command = recipe ? recipe.commandLine : "gem install fastlane";
  return {
    id: "fastlane",
    label: "fastlane",
    status: "missing",
    detail: "The upload tool, fastlane, is not installed on this computer.",
    fix: `Install fastlane once (free, open source), then check again. Run: ${command}`,
    docUrl: FASTLANE_INSTALL_URL,
    install: recipe
      ? { recipeId: recipe.recipeId, label: recipe.label, command: recipe.commandLine }
      : null,
  };
}

function credentialsPrerequisite(facts: ReleasePrerequisiteFacts): ReleasePrerequisite {
  if (facts.credentialsPath) {
    return {
      id: "credentials",
      label: `${storeLabel(facts.platform)} credentials`,
      status: "satisfied",
      detail: `A ${storeLabel(facts.platform)} credential file is connected for this project.`,
      fix: null,
      docUrl: facts.platform === "android" ? PLAY_SETUP_URL : APPLE_KEYS_URL,
      install: null,
    };
  }
  return {
    id: "credentials",
    label: `${storeLabel(facts.platform)} credentials`,
    status: "missing",
    detail: `No ${storeLabel(facts.platform)} credentials are connected for this project.`,
    fix:
      `Put ${CREDENTIAL_FILE[facts.platform]} in .amble/store/ inside the project, ` +
      `or point ${CREDENTIAL_ENV[facts.platform]} at it. Keep credentials out of commits.`,
    docUrl: facts.platform === "android" ? PLAY_SETUP_URL : APPLE_KEYS_URL,
    install: null,
  };
}

function appIdentityPrerequisite(facts: ReleasePrerequisiteFacts): ReleasePrerequisite {
  if (facts.appIdentifier) {
    return {
      id: "app-identity",
      label: "App identity",
      status: "satisfied",
      detail: `This project publishes as ${facts.appIdentifier}.`,
      fix: null,
      docUrl: null,
      install: null,
    };
  }
  return {
    id: "app-identity",
    label: "App identity",
    status: "missing",
    detail: "This project has no bundle identifier or package name yet.",
    fix:
      facts.platform === "android"
        ? "Set expo.android.package in app.json (or app.config.js), then check again."
        : "Set expo.ios.bundleIdentifier in app.json (or app.config.js), then check again.",
    docUrl: null,
    install: null,
  };
}

function gitSourcePrerequisite(facts: ReleasePrerequisiteFacts): ReleasePrerequisite {
  if (facts.branch && facts.remote) {
    return {
      id: "git-source",
      label: "Push your work",
      status: "satisfied",
      detail: `Your work will be committed and pushed to ${facts.remote}/${facts.branch}.`,
      fix: null,
      docUrl: null,
      install: null,
    };
  }
  return {
    id: "git-source",
    label: "Push your work",
    status: "missing",
    detail: facts.branch
      ? "This project has no git remote to push to."
      : "This project is not connected to git.",
    fix: "Connect the project to a git remote, or choose to publish the current tree.",
    docUrl: null,
    install: null,
  };
}

function androidProjectPrerequisite(facts: ReleasePrerequisiteFacts): ReleasePrerequisite {
  return {
    id: "android-project",
    label: "Android project",
    status: "satisfied",
    detail: facts.androidProjectExists
      ? "The native Android project is generated."
      : "The native Android project will be generated before the build.",
    fix: null,
    docUrl: null,
    install: null,
  };
}

function androidToolchainPrerequisite(facts: ReleasePrerequisiteFacts): ReleasePrerequisite {
  if (facts.androidToolchainReady) {
    return {
      id: "android-toolchain",
      label: "Android build tools",
      status: "satisfied",
      detail: "A JDK and the Android SDK are available on this computer.",
      fix: null,
      docUrl: ANDROID_SDK_URL,
      install: null,
    };
  }
  return {
    id: "android-toolchain",
    label: "Android build tools",
    status: "missing",
    detail: "The Android build tools are not available on this computer.",
    fix: "Install a JDK and the Android SDK, then check again.",
    docUrl: ANDROID_SDK_URL,
    install: null,
  };
}

function androidSigningPrerequisite(facts: ReleasePrerequisiteFacts): ReleasePrerequisite {
  if (facts.signingReady) {
    return {
      id: "android-signing",
      label: "Release signing",
      status: "satisfied",
      detail: "A release signing config with a real upload keystore is set up.",
      fix: null,
      docUrl: STORE_SUBMISSION_DOC,
      install: null,
    };
  }
  return {
    id: "android-signing",
    label: "Release signing",
    status: "missing",
    detail:
      "This project has no Android release signing set up, so a build would be debug-signed and rejected by Play.",
    fix: "Add a release signingConfig with your upload keystore (not debug.keystore) in android/app/build.gradle.",
    docUrl: STORE_SUBMISSION_DOC,
    install: null,
  };
}

function iosHostPrerequisite(facts: ReleasePrerequisiteFacts): ReleasePrerequisite {
  if (facts.hostPlatform === "darwin") {
    return {
      id: "ios-host",
      label: "Apple hardware",
      status: "satisfied",
      detail: "This Mac can sign and upload the iOS build.",
      fix: null,
      docUrl: STORE_SUBMISSION_DOC,
      install: null,
    };
  }
  return {
    id: "ios-host",
    label: "Apple hardware",
    status: "manual",
    detail: "iOS builds must be signed and uploaded from a Mac.",
    fix: "Run Amble on a Mac to build and upload this app.",
    docUrl: STORE_SUBMISSION_DOC,
    install: null,
  };
}

function iosToolchainPrerequisite(facts: ReleasePrerequisiteFacts): ReleasePrerequisite {
  const projectDetail = facts.iosProjectExists
    ? "The native iOS project is generated."
    : "The native iOS project will be generated before the build.";
  if (facts.iosToolchainReady) {
    return {
      id: "ios-artifact",
      label: "iOS build",
      status: "satisfied",
      detail: `Xcode will archive and export the App Store .ipa. ${projectDetail}`,
      fix: null,
      docUrl: STORE_SUBMISSION_DOC,
      install: null,
    };
  }
  return {
    id: "ios-artifact",
    label: "iOS build",
    status: "missing",
    detail: "Xcode and its command line tools are needed to build and sign the iOS app.",
    fix: "Install Xcode, open it once, and sign in with your Apple ID, then check again.",
    docUrl: STORE_SUBMISSION_DOC,
    install: null,
  };
}

/**
 * Build the wizard's checklist in the order the user should read it: identity,
 * source handling, the upload tool, credentials, then the platform build. Every
 * requirement gets a status, so the sheet shows all of them, not only the first.
 */
export function buildReleasePrerequisites(facts: ReleasePrerequisiteFacts): ReleasePrerequisite[] {
  const items: ReleasePrerequisite[] = [appIdentityPrerequisite(facts)];
  if (facts.sourceChoice === "push-uncommitted") items.push(gitSourcePrerequisite(facts));
  items.push(fastlanePrerequisite(facts), credentialsPrerequisite(facts));
  if (facts.platform === "android") {
    items.push(
      androidProjectPrerequisite(facts),
      androidToolchainPrerequisite(facts),
      androidSigningPrerequisite(facts),
    );
  } else {
    items.push(iosHostPrerequisite(facts), iosToolchainPrerequisite(facts));
  }
  return items;
}
