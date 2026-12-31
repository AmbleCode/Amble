// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { MIN_DESKTOP_CENTER_WIDTH } from "@/shell-layout/viewport-model";
import { MAX_SIDEBAR_WIDTH, MIN_SIDEBAR_WIDTH } from "@/stores/panel-store";

export { MIN_DESKTOP_CENTER_WIDTH };

const HOSTLESS_APP_CHROME_PATHNAMES = new Set([
  "/open-project",
  "/new",
  "/schedules",
  "/waiting",
  "/activity",
  "/artifacts",
  "/customize",
  "/dots",
  // Shared chats sit in the sidebar, and a guest may have paired no computer.
  "/shared-chat",
  // The chooser opens before a computer is chosen, so it cannot be a host route.
  "/remote-desktop",
]);

/**
 * Top-level routes outside `/h/<serverId>` that still live inside the app chrome. The left
 * sidebar (and so every "open sidebar" control, including the Bots "Main menu" button) is only
 * mounted when the route is listed here or belongs to a known host.
 */
export function isHostlessAppChromePathname(pathname: string): boolean {
  return HOSTLESS_APP_CHROME_PATHNAMES.has(pathname);
}

/**
 * The overlay sidebar starts at the window's left edge, over the workspace's safe-area padding, so
 * its content takes the left inset itself. The dock sits inside app chrome, which already pads it.
 */
export function resolveDesktopSidebarInsetLeft(input: {
  overlay: boolean;
  safeAreaLeft: number;
}): number {
  return input.overlay ? input.safeAreaLeft : 0;
}

/**
 * The overlay sidebar also starts at the window's top edge, over the layout surface's top padding,
 * so it takes the window's top inset. The dock reads the inset the surface leaves its content.
 */
export function resolveDesktopSidebarInsetTop(input: {
  overlay: boolean;
  safeAreaTop: number;
  windowSafeAreaTop: number;
}): number {
  return input.overlay ? input.windowSafeAreaTop : input.safeAreaTop;
}

function resolveDesktopPanelWidth(input: {
  requestedWidth: number;
  viewportWidth: number;
  minimumWidth: number;
  maximumWidth: number;
}): number {
  "worklet";
  const maximumVisibleWidth = Math.max(
    input.minimumWidth,
    Math.min(input.maximumWidth, input.viewportWidth - MIN_DESKTOP_CENTER_WIDTH),
  );
  return Math.max(input.minimumWidth, Math.min(maximumVisibleWidth, input.requestedWidth));
}

export function resolveDesktopSidebarWidth(input: {
  requestedWidth: number;
  viewportWidth: number;
}): number {
  "worklet";
  return resolveDesktopPanelWidth({
    ...input,
    minimumWidth: MIN_SIDEBAR_WIDTH,
    maximumWidth: MAX_SIDEBAR_WIDTH,
  });
}

/**
 * Dragging the sidebar this far under its narrowest width folds it into the icon rail. The gap
 * below the minimum keeps the narrowest full sidebar usable.
 */
export const SIDEBAR_RAIL_SNAP_WIDTH = MIN_SIDEBAR_WIDTH - 32;
/** Above the snap width, so a pointer resting on the threshold does not flicker between the two. */
export const SIDEBAR_RAIL_RESTORE_WIDTH = MIN_SIDEBAR_WIDTH - 16;

/** Whether a drag that asks for `requestedWidth` shows the icon rail. */
export function resolveSidebarRailSnap(input: {
  requestedWidth: number;
  snapped: boolean;
}): boolean {
  "worklet";
  return input.snapped
    ? input.requestedWidth < SIDEBAR_RAIL_RESTORE_WIDTH
    : input.requestedWidth < SIDEBAR_RAIL_SNAP_WIDTH;
}

export function resolveSidebarActivity(
  visible: boolean,
  compact: boolean,
  mobileActive: boolean,
): boolean {
  return visible && (!compact || mobileActive);
}
