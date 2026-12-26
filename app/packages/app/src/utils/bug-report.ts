import { AMBLE_ISSUES_URL } from "@/features/navigation/branding";
import { resolveAppVersion } from "@/utils/app-version";
import { openExternalUrl } from "@/utils/open-external-url";

/** A new issue on Amble's tracker, with the version filled in so the build names itself. */
export function buildBugReportUrl(appVersion: string | null): string {
  const url = new URL(AMBLE_ISSUES_URL);
  if (appVersion) {
    url.searchParams.set("body", `Amble version: ${appVersion}`);
  }
  return url.toString();
}

export function openBugReport(): void {
  void openExternalUrl(buildBugReportUrl(resolveAppVersion()));
}
