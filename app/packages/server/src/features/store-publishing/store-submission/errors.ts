export class StoreSubmissionError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly hint?: string,
  ) {
    super(message);
    this.name = "StoreSubmissionError";
  }
}

export const STORE_SUBMISSION_DOC = "docs/releases/store-submission-fastlane.md";

export const STORE_SUBMISSION_CODES = {
  notReady: "STORE_SUBMISSION_NOT_READY",
  fastlaneFailed: "STORE_FASTLANE_FAILED",
  fastlaneMissing: "STORE_FASTLANE_MISSING",
  installUnknownRecipe: "STORE_INSTALL_UNKNOWN_RECIPE",
  unknownAction: "STORE_ACTION_UNKNOWN",
  undeclaredParameter: "STORE_ACTION_UNDECLARED_PARAMETER",
  missingParameter: "STORE_ACTION_MISSING_PARAMETER",
  missingRequirement: "STORE_ACTION_MISSING_REQUIREMENT",
  projectLane: "STORE_PROJECT_LANE_PRESENT",
  unknownWebProvider: "STORE_WEB_UNKNOWN_PROVIDER",
  webSetupDenied: "STORE_WEB_SETUP_DENIED",
  webSetupBusy: "STORE_WEB_SETUP_BUSY",
  webSetupFailed: "STORE_WEB_SETUP_FAILED",
  webSetupTimeout: "STORE_WEB_SETUP_TIMEOUT",
  webDeployFailed: "STORE_WEB_DEPLOY_FAILED",
  credentialStorageUnsafe: "STORE_CREDENTIAL_STORAGE_UNSAFE",
  scriptNotAdded: "STORE_SCRIPT_NOT_ADDED",
  scriptChanged: "STORE_SCRIPT_SOURCE_CHANGED",
  scriptInvalid: "STORE_SCRIPT_INVALID",
  scriptOwnerRequired: "STORE_SCRIPT_OWNER_REQUIRED",
  scriptStorage: "STORE_SCRIPT_STORAGE_FAILED",
  scriptFailed: "STORE_SCRIPT_FAILED",
  projectCodeConsentRequired: "STORE_PROJECT_CODE_CONSENT_REQUIRED",
  projectCodeConsentOwnerRequired: "STORE_PROJECT_CODE_CONSENT_OWNER_REQUIRED",
  projectCodeConsentStorage: "STORE_PROJECT_CODE_CONSENT_STORAGE_FAILED",
} as const;
