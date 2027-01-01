import type { BrowserRecord } from "@/desktop/browser/store";

/**
 * Which session a browser tab uses. A named profile picked in the tab follows the tab's route,
 * including through the workspace computer. Private previews and the app-only viewer keep their
 * own session on this computer and are never routed.
 */
export function resolvePaneSessionProfile(
  browser: Pick<BrowserRecord, "profileId" | "profileSlug" | "profilePartition"> | null,
  appOnlyViewer: boolean,
): { keepsLocalSession: boolean; profileSlug: string } {
  const keepsLocalSession = Boolean(browser?.profilePartition) || appOnlyViewer;
  const namedProfileId =
    browser?.profileId && browser.profileId !== "default" ? browser.profileId : null;
  return {
    keepsLocalSession,
    profileSlug: namedProfileId ?? browser?.profileSlug ?? "default",
  };
}
