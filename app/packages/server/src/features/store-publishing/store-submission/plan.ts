import { buildFastlaneCommand } from "./commands.js";
import { STORE_SUBMISSION_DOC } from "./errors.js";
import type { StorePlatform, StoreSubmissionFacts, StoreSubmissionPlan } from "./types.js";

export const STORE_SUBMISSION_DEFAULTS = {
  track: "internal",
  releaseStatus: "draft",
} as const;

function platformLabel(platform: StorePlatform): string {
  return platform === "ios" ? "App Store Connect" : "Google Play";
}

function manual(platform: StorePlatform, reason: string, nextStep: string): StoreSubmissionPlan {
  return { status: "manual", platform, reason, nextStep };
}

export interface StoreSubmissionPlanOptions {
  /**
   * Upload-only callers must point at an artifact that already exists. A
   * build-and-upload release runs the build step first, so the artifact is
   * expected after this check rather than before it.
   */
  requireArtifact?: boolean;
}

/**
 * Decide whether a user project can be submitted to a store, and with what exact
 * command. Every unmet requirement returns one plain-language reason and the next
 * step rather than a bare failure. The caller checks artifact existence and tool
 * availability; this function owns only the decision order and the command shape.
 */
export function planStoreSubmission(
  facts: StoreSubmissionFacts,
  options: StoreSubmissionPlanOptions = {},
): StoreSubmissionPlan {
  const { platform } = facts;
  const requireArtifact = options.requireArtifact ?? true;

  if (!facts.appIdentifier) {
    return manual(
      platform,
      "This project does not have its own bundle identifier or package name yet.",
      "Set the app's identifier in project settings, then try again.",
    );
  }
  if (!facts.artifactPath) {
    return manual(
      platform,
      "There is no signed build to submit yet.",
      "Build a store artifact first, then submit that file.",
    );
  }
  if (requireArtifact && !facts.artifactExists) {
    return manual(
      platform,
      "The signed build file could not be found.",
      "Rebuild the artifact, then submit the new file.",
    );
  }
  if (platform === "ios" && facts.hostPlatform !== "darwin") {
    return manual(
      platform,
      "iOS uploads need Apple hardware to deliver the build.",
      `Run this on a Mac. See ${STORE_SUBMISSION_DOC}.`,
    );
  }
  if (!facts.fastlaneInstalled) {
    return manual(
      platform,
      "The store upload tool, fastlane, is not installed on this computer.",
      "Install fastlane once (free, open source), then try again.",
    );
  }
  if (!facts.credentialsPath) {
    return manual(
      platform,
      `No ${platformLabel(platform)} credentials are connected for this project.`,
      "Connect your store credentials, then try again.",
    );
  }

  const command = buildFastlaneCommand({
    platform,
    appIdentifier: facts.appIdentifier,
    artifactPath: facts.artifactPath,
    credentialsPath: facts.credentialsPath,
    track: facts.track ?? STORE_SUBMISSION_DEFAULTS.track,
    releaseStatus: facts.releaseStatus ?? STORE_SUBMISSION_DEFAULTS.releaseStatus,
    ...(facts.fastlaneCommand ? { fastlaneCommand: facts.fastlaneCommand } : {}),
    ...(facts.fastlaneEnv ? { fastlaneEnv: facts.fastlaneEnv } : {}),
  });
  return {
    status: "ready",
    platform,
    summary:
      platform === "android"
        ? `Uploads the build to the ${facts.track ?? STORE_SUBMISSION_DEFAULTS.track} track on Google Play.`
        : "Uploads the build to App Store Connect for processing.",
    command,
  };
}
