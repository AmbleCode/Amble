import {
  parseHostAgentRouteFromPathname,
  parseHostWorkspaceRouteFromPathname,
} from "@/utils/host-routes";

export type MobileNavigationPanel = "agent" | "agent-list" | "file-explorer";

/** The Studio/Agent pane is the workspace route or a full-screen agent route. */
export function isStudioAgentRoute(pathname: string): boolean {
  return (
    parseHostWorkspaceRouteFromPathname(pathname) !== null ||
    parseHostAgentRouteFromPathname(pathname) !== null
  );
}

/**
 * The App|Agent dock belongs to the Studio/Agent pane only. The Library route and the
 * compact Files overlay are different destinations, so the dock and the bottom inset it
 * owns must not appear there. The owner of that inset consumes the same predicate.
 */
export function shouldShowMobileNavigation(input: {
  isCompactLayout: boolean;
  chromeEnabled: boolean;
  isWorkspaceFocusModeEnabled: boolean;
  mobilePanel: MobileNavigationPanel;
  pathname: string;
}): boolean {
  return (
    input.isCompactLayout &&
    input.chromeEnabled &&
    !input.isWorkspaceFocusModeEnabled &&
    input.mobilePanel === "agent" &&
    isStudioAgentRoute(input.pathname)
  );
}
