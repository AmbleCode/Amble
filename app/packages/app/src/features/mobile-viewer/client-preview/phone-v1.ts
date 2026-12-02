/**
 * Remote project previews and received app shares on a phone.
 *
 * The store listing advertises interactive phone preview, so the submitted
 * production build must ship with both gates enabled. The owner qualified the
 * flow against a store candidate and set the flag in the eas.json production
 * profile, which `production-apk` extends.
 *
 * Preview is available by default, including local iPhone archives and development
 * builds that do not inherit EAS environment variables. An explicit "0" remains
 * a rollback switch. Release profiles still pin "1" and are checked by the tests.
 */
const PHONE_PREVIEW = process.env.EXPO_PUBLIC_AMBLE_QA_PHONE_PREVIEW !== "0";
export const PHONE_PROJECT_PREVIEW_V1_ENABLED = PHONE_PREVIEW;
export const PHONE_SHARED_APP_V1_ENABLED = PHONE_PREVIEW;

export function phonePreviewV1Unavailable(
  platform: string,
  kind: "project" | "shared-app",
): boolean {
  if (platform !== "android" && platform !== "ios") return false;
  return kind === "project" ? !PHONE_PROJECT_PREVIEW_V1_ENABLED : !PHONE_SHARED_APP_V1_ENABLED;
}

export const PHONE_PROJECT_PREVIEW_V1_MESSAGE =
  "Project app preview is incomplete in this phone release. Open it in Amble on a computer.";
export const PHONE_SHARED_APP_V1_MESSAGE =
  "Shared app viewing and invitations are incomplete in this phone release. Saved access stays on this device; use Amble on a computer.";
