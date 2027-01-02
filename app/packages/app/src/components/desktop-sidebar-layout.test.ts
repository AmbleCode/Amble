// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { describe, expect, it } from "vitest";
import {
  resolveDesktopDivisionLayout,
  resolveWorkspaceActionPlacement,
  resolveWorkspaceBarActions,
  type WindowLayout,
} from "@/window-layout";
import {
  isHostlessAppChromePathname,
  resolveDesktopSidebarInsetLeft,
  resolveDesktopSidebarInsetTop,
  resolveSidebarActivity,
  resolveDesktopSidebarWidth,
  resolveSidebarRailSnap,
  SIDEBAR_RAIL_RESTORE_WIDTH,
  SIDEBAR_RAIL_SNAP_WIDTH,
} from "@/components/desktop-sidebar-layout";

describe("desktop sidebar layout", () => {
  const geometry: WindowLayout = {
    bounds: { x: 0, y: 0, width: 951, height: 669 },
    verticalBarEdge: "trailing",
    verticalBar: { x: 875, y: 160, width: 44, height: 450 },
    divisions: [{ x: 465, y: 0, width: 21, height: 669 }],
  };

  it("places workspace action symbols in the reported trailing bar", () => {
    expect(resolveWorkspaceActionPlacement(geometry)).toBe("vertical-bar");
    expect(resolveWorkspaceActionPlacement(null)).toBe("header");
    expect(resolveWorkspaceActionPlacement({ ...geometry, verticalBarEdge: "none" })).toBe(
      "header",
    );
    expect(resolveWorkspaceActionPlacement({ ...geometry, verticalBar: null })).toBe("header");
    expect(resolveWorkspaceActionPlacement({ ...geometry, verticalBarEdge: "leading" })).toBe(
      "header",
    );
  });

  it("shows the tab count only for the compact header selection", () => {
    expect(resolveWorkspaceBarActions("compact")).toEqual(["tab-count", "overflow", "explorer"]);
    expect(resolveWorkspaceBarActions("full")).toEqual(["overflow", "explorer"]);
  });

  it("allocates both panels around a live division without clamping to saved sidebar widths", () => {
    const input = {
      geometry,
      windowWidth: 951,
      windowHeight: 669,
      leftInset: 0,
      rightInset: 84,
    };
    expect(resolveDesktopDivisionLayout(input)).toEqual({
      sidebarWidth: 465,
      gap: 21,
      contentWidth: 381,
    });
    expect(
      resolveDesktopDivisionLayout({ ...input, geometry: { ...geometry, divisions: [] } }),
    ).toBeNull();
    expect(
      resolveDesktopDivisionLayout({ ...input, windowWidth: 669, windowHeight: 951 }),
    ).toBeNull();
    expect(resolveDesktopDivisionLayout({ ...input, geometry: null })).toBeNull();
    expect(
      resolveDesktopDivisionLayout({
        ...input,
        geometry: { ...geometry, divisions: [{ x: 0, y: 325, width: 951, height: 19 }] },
      }),
    ).toBeNull();
  });

  it("activates a revealed folded sidebar while preserving closed desktop intent", () => {
    expect(resolveSidebarActivity(true, false, false)).toBe(true);
    expect(resolveSidebarActivity(false, false, false)).toBe(false);
    expect(resolveSidebarActivity(true, true, false)).toBe(false);
    expect(resolveSidebarActivity(true, true, true)).toBe(true);
  });

  it("clamps a persisted wide sidebar to preserve the center pane", () => {
    const atHalfScreen = resolveDesktopSidebarWidth({ requestedWidth: 600, viewportWidth: 751 });
    expect(atHalfScreen).toBe(351);
    expect(751 - atHalfScreen).toBe(400);

    const atBreakpoint = resolveDesktopSidebarWidth({ requestedWidth: 600, viewportWidth: 720 });
    expect(atBreakpoint).toBe(320);
    expect(720 - atBreakpoint).toBe(400);

    expect(resolveDesktopSidebarWidth({ requestedWidth: 600, viewportWidth: 1440 })).toBe(600);
  });
});

it("insets an overlay sidebar's content by the left safe area and leaves the dock to app chrome", () => {
  expect(resolveDesktopSidebarInsetLeft({ overlay: true, safeAreaLeft: 20 })).toBe(20);
  expect(resolveDesktopSidebarInsetLeft({ overlay: false, safeAreaLeft: 20 })).toBe(0);
});

describe("isHostlessAppChromePathname", () => {
  it("keeps the sidebar mounted on the Bots route so its open-sidebar controls work", () => {
    expect(isHostlessAppChromePathname("/dots")).toBe(true);
    expect(isHostlessAppChromePathname("/activity")).toBe(true);
    expect(isHostlessAppChromePathname("/remote-desktop")).toBe(true);
    expect(isHostlessAppChromePathname("/welcome")).toBe(false);
  });
});

it("gives the overlay sidebar the window's top inset, which a wide layout surface spends", () => {
  // A wide web surface pads the status bar itself and leaves its content a top inset of 0.
  expect(
    resolveDesktopSidebarInsetTop({ overlay: true, safeAreaTop: 0, windowSafeAreaTop: 32 }),
  ).toBe(32);
  expect(
    resolveDesktopSidebarInsetTop({ overlay: false, safeAreaTop: 0, windowSafeAreaTop: 32 }),
  ).toBe(0);
});

describe("resolveSidebarRailSnap", () => {
  const snap = (requestedWidth: number, snapped = false) =>
    resolveSidebarRailSnap({ requestedWidth, snapped });

  it("keeps the narrowest full sidebar and a little past it", () => {
    expect(snap(200)).toBe(false);
    expect(snap(SIDEBAR_RAIL_SNAP_WIDTH)).toBe(false);
  });

  it("folds into the rail below the snap width", () => {
    expect(snap(SIDEBAR_RAIL_SNAP_WIDTH - 1)).toBe(true);
  });

  it("holds the rail until the drag is clearly wider again", () => {
    expect(snap(SIDEBAR_RAIL_SNAP_WIDTH + 1, true)).toBe(true);
    expect(snap(SIDEBAR_RAIL_RESTORE_WIDTH - 1, true)).toBe(true);
    expect(snap(SIDEBAR_RAIL_RESTORE_WIDTH, true)).toBe(false);
  });
});
