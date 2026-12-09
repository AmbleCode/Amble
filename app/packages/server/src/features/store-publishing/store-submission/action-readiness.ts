import type {
  FastlaneActionId,
  FastlaneActionParameters,
} from "@getpaseo/protocol/store-submission";
import { StoreSubmissionError, STORE_SUBMISSION_CODES } from "./errors.js";
import { hasProjectLane } from "./fastlane-safety.js";
import { RELEASE_TOOL_REQUIREMENTS } from "./requirement-messages.js";
import { screenshotRequirement, screenshotToolRequirement } from "./screenshot-requirements.js";
import {
  listFastlaneActions,
  type FastlaneAction,
  type FastlaneCredentialKind,
} from "./fastlane-actions.js";
import {
  readExpoConfigDocument,
  hasDynamicExpoConfig,
  isFastlaneAvailable,
  resolveActionContext,
  resolveAppIdentifier,
  resolveAppIdentifierFromDocument,
  type StoreActionContext,
  type StoreReleaseEnvironment,
} from "./inspect.js";

/**
 * The credential each kind needs, named the way the Publish sheet names it, so a
 * missing file is reported as the step that fixes it rather than a file path.
 */
const CREDENTIAL_MESSAGES: Record<FastlaneCredentialKind, string> = {
  "play-service-account": RELEASE_TOOL_REQUIREMENTS.playKey,
  "asc-api-key": RELEASE_TOOL_REQUIREMENTS.appStoreKey,
  "signing-repo": RELEASE_TOOL_REQUIREMENTS.signingRepo,
  "match-password": RELEASE_TOOL_REQUIREMENTS.matchPassword,
};

const ARTIFACT_MESSAGES = {
  android: RELEASE_TOOL_REQUIREMENTS.androidBundle,
  ios: RELEASE_TOOL_REQUIREMENTS.iosArtifact,
} as const;

/** These install what they fetch into the macOS keychain; elsewhere they finish nothing. */
function macRequirement(env: StoreReleaseEnvironment, id: FastlaneActionId): string | null {
  if (id !== "ios.cert" && id !== "ios.match") return null;
  return (env.platform ?? process.platform) === "darwin"
    ? null
    : RELEASE_TOOL_REQUIREMENTS.macSigning;
}

/**
 * The artifact the action will hand to fastlane. Android's path is conventional
 * (`resolveActionContext` returns it whenever the native project exists), so existence
 * is checked here; the run uses the same path, so this never invents a blocker the
 * upload would not hit.
 */
function hasArtifact(
  action: FastlaneAction,
  context: StoreActionContext,
  env: StoreReleaseEnvironment,
): boolean {
  if (!context.artifactPath) return false;
  if (action.platform === "ios") return true;
  return env.exists(context.artifactPath);
}

/**
 * The first requirement this project has not met, as one plain-language line, or
 * `null` when the host can prove nothing is missing.
 *
 * Only provable facts count. A screenshot test target is deliberately not checked:
 * Amble cannot tell a project's own test target from a missing one, and refusing on
 * that guess would block a project that is ready. `snapshot`/`screengrab` still
 * report fastlane's own error if the target is absent.
 */
function firstUnmetRequirement(
  action: FastlaneAction,
  context: StoreActionContext,
  env: StoreReleaseEnvironment,
  cwd: string,
): string | null {
  // Framing needs captured files, while store and capture tools need an identity.
  if (action.id === "screenshots.frame") {
    // This action is store-agnostic and never needs an iOS identity. The selected
    // platform is checked at execution; the catalog only reports a missing pair.
    return !env.exists(env.join(cwd, "fastlane/screenshots")) &&
      !env.exists(env.join(cwd, "fastlane/metadata/android"))
      ? RELEASE_TOOL_REQUIREMENTS.framingNeedsCaptures
      : null;
  }
  if (!context.appIdentifier)
    return hasDynamicExpoConfig(env, cwd)
      ? RELEASE_TOOL_REQUIREMENTS.identityNeedsNewerClient
      : RELEASE_TOOL_REQUIREMENTS.identity;
  const screenshot = screenshotRequirement(env, cwd, action.id);
  if (screenshot) return screenshot;
  if (
    action.id === "ios.pem" &&
    (!env.env.FASTLANE_USER || (!env.env.FASTLANE_SESSION && !env.env.FASTLANE_PASSWORD))
  )
    return RELEASE_TOOL_REQUIREMENTS.appleSession;
  for (const kind of action.requires.credentials ?? []) {
    if (kind === "match-password") {
      if (!context.secretValues["match-password"]) return CREDENTIAL_MESSAGES[kind];
    } else if (!context.credentialsPaths[kind]) return CREDENTIAL_MESSAGES[kind];
  }
  if (action.requires.signingRepo && !context.signingRepo) {
    return CREDENTIAL_MESSAGES["signing-repo"];
  }
  if (action.requires.artifact && !hasArtifact(action, context, env)) {
    return ARTIFACT_MESSAGES[action.platform];
  }
  return null;
}

/** What stops every action at once, in the order a run would hit it. */
async function sharedRequirement(
  env: StoreReleaseEnvironment,
  cwd: string,
  probeHostTools: boolean,
): Promise<string | null> {
  if (hasProjectLane(env, cwd)) return RELEASE_TOOL_REQUIREMENTS.projectLane;
  if (probeHostTools && !(await isFastlaneAvailable(env, cwd)))
    return RELEASE_TOOL_REQUIREMENTS.fastlaneMissing;
  return null;
}

/**
 * What each curated action still needs in this project, so the Release tools page can
 * say so before someone presses Run instead of discovering it from a failed command.
 * One `resolveActionContext` per store; the host owns every fact here.
 * `probeHostTools: false` returns static requirements only. Absence of an unmet
 * item does not establish host-tool or device readiness for those callers.
 */
export async function resolveActionUnmetRequirements(
  env: StoreReleaseEnvironment,
  cwd: string,
  options: { allowProjectCode?: boolean; probeHostTools?: boolean } = {},
): Promise<Partial<Record<FastlaneActionId, string>>> {
  const blocker = await sharedRequirement(env, cwd, options.probeHostTools !== false);
  if (blocker)
    return Object.fromEntries(listFastlaneActions().map((action) => [action.id, blocker]));
  const platforms = new Set<"ios" | "android">(["ios", "android"]);
  // Read static config once for both stores. Catalog reads never run project code.
  // The tool probes below are independent per action, so they run together rather than
  // one after another.
  const document = await readExpoConfigDocument(env, cwd, options);
  const contexts = new Map<"ios" | "android", StoreActionContext>();
  for (const platform of platforms) {
    contexts.set(
      platform,
      await resolveActionContext(
        env,
        cwd,
        platform,
        resolveAppIdentifierFromDocument(env, cwd, platform, document),
      ),
    );
  }
  const actions = listFastlaneActions();
  const reasons = await Promise.all(
    actions.map(async (action) => {
      const context = contexts.get(action.platform);
      if (!context) return null;
      return (
        macRequirement(env, action.id) ??
        firstUnmetRequirement(action, context, env, cwd) ??
        (options.probeHostTools === false
          ? null
          : await screenshotToolRequirement(env, cwd, action.id))
      );
    }),
  );
  const unmet: Partial<Record<FastlaneActionId, string>> = {};
  for (const [index, reason] of reasons.entries()) {
    if (reason) unmet[actions[index]!.id] = reason;
  }
  return unmet;
}

/** Execution rechecks the selected platform and required inputs at the host boundary. */
export async function resolveActionExecutionContext(
  env: StoreReleaseEnvironment,
  cwd: string,
  action: FastlaneAction,
  parameters: FastlaneActionParameters,
): Promise<StoreActionContext> {
  const unmet =
    macRequirement(env, action.id) ??
    screenshotRequirement(env, cwd, action.id, parameters) ??
    (await screenshotToolRequirement(env, cwd, action.id));
  if (unmet) throw new StoreSubmissionError(STORE_SUBMISSION_CODES.notReady, unmet, unmet);
  if (action.id === "screenshots.frame")
    return {
      appIdentifier: null,
      artifactPath: null,
      credentialsPaths: {},
      secretValues: {},
      signingRepo: null,
    };
  const context = await resolveActionContext(
    env,
    cwd,
    action.platform,
    await resolveAppIdentifier(env, cwd, action.platform, { allowProjectCode: true }),
  );
  if (!context.appIdentifier)
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.notReady,
      "This project has no bundle identifier or package name yet.",
      RELEASE_TOOL_REQUIREMENTS.identityNextStep,
    );
  if (action.requires.artifact && (!context.artifactPath || !env.exists(context.artifactPath)))
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.missingRequirement,
      "Build the signed store artifact before uploading.",
    );
  if (
    action.id === "ios.pem" &&
    (!env.env.FASTLANE_USER || (!env.env.FASTLANE_SESSION && !env.env.FASTLANE_PASSWORD))
  )
    throw new StoreSubmissionError(
      STORE_SUBMISSION_CODES.notReady,
      "Push certificates need an Apple ID session on this computer. App Store Connect API keys cannot authorize pem.",
    );
  return context;
}
