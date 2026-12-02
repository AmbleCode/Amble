import type { TFunction } from "i18next";
import type { ReleasePrerequisiteId, StorePlatform } from "@getpaseo/protocol/store-submission";

export type StoreGuideTopicId =
  | "app-identity"
  | "git-source"
  | "install-fastlane"
  | "play-credentials"
  | "apple-credentials"
  | "android-signing"
  | "android-toolchain"
  | "ios-build"
  | "build-android";

export interface StoreGuideLink {
  label: string;
  url: string;
}

/** A value the guide page collects and writes into the project's config. */
export interface StoreGuideField {
  kind: "app-identity";
  placeholder: string;
}

export interface StoreGuideTopic {
  id: StoreGuideTopicId;
  title: string;
  paragraphs: readonly string[];
  links: readonly StoreGuideLink[];
  field?: StoreGuideField;
}

// Setup guidance only, mirroring the fastlane quick path at
// docs/releases/store-submission-fastlane.md. Sources: docs.fastlane.tools installing-fastlane,
// actions/supply#setting-up-supply, app-store-connect-api, and Expo local credentials (2026-09-17).
const TOPICS: Record<StoreGuideTopicId, StoreGuideTopic> = {
  "app-identity": {
    id: "app-identity",
    title: "Set the app identity",
    paragraphs: [
      "Every store release needs the project's own bundle identifier (Apple) or package name (Google Play). It must match the app you already created in the store.",
      "In app.json, set expo.android.package for Google Play and expo.ios.bundleIdentifier for the App Store. Do not reuse another app's identity.",
      "After setting it, run a fresh build so the identifier is baked into the app.",
    ],
    links: [
      {
        label: "Expo app config reference",
        url: "https://docs.expo.dev/versions/latest/config/app/",
      },
    ],
    field: { kind: "app-identity", placeholder: "com.yourcompany.app" },
  },
  "git-source": {
    id: "git-source",
    title: "Release from a branch",
    paragraphs: [
      "Publishing the current tree needs no git. Releasing from a branch needs the project to be a git repository with that branch available: Amble switches to the branch, then builds its committed state.",
      "Amble never switches branches while the working tree has uncommitted changes. Commit or stash them first, or publish the current tree instead.",
      "Your store credentials stay in .amble/ inside the project; Amble never includes them in a commit.",
    ],
    links: [
      {
        label: "Git remotes",
        url: "https://git-scm.com/book/en/v2/Git-Basics-Working-with-Remotes",
      },
    ],
  },
  "install-fastlane": {
    id: "install-fastlane",
    title: "Install fastlane",
    paragraphs: [
      "fastlane is the free, open-source tool that uploads your signed build to Google Play or App Store Connect. It runs on your computer and needs no Amble account.",
      "It runs on Ruby 3.1 or newer. On macOS the simplest route is Homebrew, which brings its own Ruby: run brew install fastlane. Anywhere Ruby is already installed, run gem install fastlane.",
      "Confirm it worked with fastlane --version, then come back and check again. Amble can run the install for you when it finds a supported package manager.",
    ],
    links: [
      { label: "fastlane install guide", url: "https://docs.fastlane.tools/#installing-fastlane" },
      { label: "fastlane project (MIT)", url: "https://github.com/fastlane/fastlane" },
    ],
  },
  "play-credentials": {
    id: "play-credentials",
    title: "Connect Google Play",
    paragraphs: [
      "Open Play Console, go to Account details, and note the Google Cloud project ID listed there.",
      "In that Google Cloud project, enable the Google Play Android Developer API, then create a service account and download its JSON key.",
      "In Play Console, open Users and permissions and invite the service-account email. Grant it release permissions.",
      "Save the downloaded JSON as .amble/store/play-service-account.json inside the project, or point the SUPPLY_JSON_KEY environment variable at it. Keep this file out of commits.",
      "You can verify the key with fastlane run validate_play_store_json_key json_key:<path>.",
    ],
    links: [
      {
        label: "fastlane Play setup",
        url: "https://docs.fastlane.tools/actions/supply/#setting-up-supply",
      },
      { label: "Open Google Play Console", url: "https://play.google.com/console/" },
    ],
  },
  "apple-credentials": {
    id: "apple-credentials",
    title: "Connect App Store Connect",
    paragraphs: [
      "In App Store Connect, open Users and Access, then Integrations, then App Store Connect API, and create a Team Key with upload access.",
      "Note the Issuer ID and the Key ID, then download the .p8 file. Apple lets you download it only once, so keep it safe.",
      "Combine key_id, issuer_id and the contents of the .p8 into one JSON file. Save it as .amble/store/asc-api-key.json, or point ASC_API_KEY_PATH at it.",
      "This is an upload key. It is not the In-App Purchase key and not your Apple ID password.",
    ],
    links: [
      {
        label: "Using the App Store Connect API",
        url: "https://docs.fastlane.tools/app-store-connect-api/",
      },
      { label: "Open App Store Connect", url: "https://appstoreconnect.apple.com/" },
    ],
  },
  "android-signing": {
    id: "android-signing",
    title: "Set up release signing",
    paragraphs: [
      "Google Play rejects a bundle signed with the debug keystore, so the project needs its own upload keystore. Keep the keystore and its passwords somewhere safe; losing them means you cannot update the app.",
      "Generate one with keytool, then add a release signingConfig that points at the storeFile in android/app/build.gradle and use it from the release build type.",
      "Amble refuses to build while only the template debug config is present, because the resulting bundle would not be accepted.",
    ],
    links: [
      {
        label: "Expo local credentials",
        url: "https://docs.expo.dev/app-signing/local-credentials/",
      },
      {
        label: "Android app signing",
        url: "https://developer.android.com/studio/publish/app-signing",
      },
    ],
  },
  "android-toolchain": {
    id: "android-toolchain",
    title: "Install the Android build tools",
    paragraphs: [
      "A release build needs a JDK and the Android SDK. Android Studio installs both in one step.",
      "Android Studio sets ANDROID_HOME for you. If you installed the SDK another way, set ANDROID_HOME or ANDROID_SDK_ROOT so Gradle can find it.",
      "Amble reuses the project's Gradle wrapper, so you do not need to install Gradle separately.",
    ],
    links: [
      {
        label: "Install Android Studio",
        url: "https://docs.expo.dev/workflow/android-studio-emulator/",
      },
    ],
  },
  "ios-build": {
    id: "ios-build",
    title: "Build iOS on this Mac",
    paragraphs: [
      "Apple requires iOS builds to be signed and uploaded from a Mac. Amble runs the build here, then uploads the App Store .ipa.",
      "Install Xcode and its command line tools, open Xcode once, and sign in with your Apple ID. Amble uses Xcode's automatic signing, so you do not need to export certificates or profiles.",
      "Amble bumps expo.ios.buildNumber before each release so App Store Connect accepts a repeat upload. The App Store Connect key uploads the build; it does not sign it.",
    ],
    links: [
      {
        label: "fastlane codesigning",
        url: "https://docs.fastlane.tools/codesigning/getting-started/",
      },
      { label: "Expo build introduction", url: "https://docs.expo.dev/build/introduction/" },
    ],
  },
  "build-android": {
    id: "build-android",
    title: "Build and upload the bundle",
    paragraphs: [
      "Amble bumps expo.android.versionCode, generates the native project when it is missing, and runs the Gradle release build for you.",
      "The build produces an .aab under android/app/build/outputs/bundle/release/app-release.aab.",
      "Uploads start on the internal track as a draft release. Promote to production as a separate, deliberate step once you have tested it.",
    ],
    links: [
      {
        label: "Google Play release tracks",
        url: "https://support.google.com/googleplay/android-developer/answer/9844485",
      },
    ],
  },
};

export function storeGuideTopic(topicId: StoreGuideTopicId): StoreGuideTopic {
  return TOPICS[topicId];
}

/**
 * The topic with its title, paragraphs and link labels translated. Structure (paragraph count,
 * link URLs, the identity field) always comes from the English source so a missing translation
 * key can never drop content.
 */
export function localizedStoreGuideTopic(
  topicId: StoreGuideTopicId,
  t: TFunction,
): StoreGuideTopic {
  const topic = TOPICS[topicId];
  const prefix = `storePublish.guide.${topicId}`;
  return {
    ...topic,
    title: t(`${prefix}.title`, { defaultValue: topic.title }),
    paragraphs: topic.paragraphs.map((paragraph, index) =>
      t(`${prefix}.p${index + 1}`, { defaultValue: paragraph }),
    ),
    links: topic.links.map((link, index) => ({
      label: t(`${prefix}.link${index + 1}`, { defaultValue: link.label }),
      url: link.url,
    })),
  };
}

/** Map a checklist item to its guide page. Items without a guide return null. */
export function guideTopicFor(
  id: ReleasePrerequisiteId,
  platform: StorePlatform,
): StoreGuideTopicId | null {
  switch (id) {
    case "app-identity":
      return "app-identity";
    case "git-source":
      return "git-source";
    case "fastlane":
      return "install-fastlane";
    case "credentials":
      return platform === "android" ? "play-credentials" : "apple-credentials";
    case "android-signing":
      return "android-signing";
    case "android-toolchain":
      return "android-toolchain";
    case "android-project":
      return "build-android";
    case "ios-host":
    case "ios-artifact":
      return "ios-build";
  }
}
