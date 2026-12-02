import { describe, expect, it } from "vitest";
import type { SplitPane } from "@/stores/workspace-layout-store";

import { resolveStudioDockPaneId } from "./studio-dock";

function pane(id: string, hidden?: boolean): SplitPane {
  return {
    id,
    tabIds: [],
    focusedTabId: null,
    ...(hidden === undefined ? {} : { hidden }),
  };
}

describe("resolveStudioDockPaneId", () => {
  it("docks under the visible side pane while that is not the Studio's own pane", () => {
    expect(resolveStudioDockPaneId({ studioPaneId: "main", sidePane: pane("side") })).toBe("side");
  });

  it("docks under its own pane when the side pane is the Studio's pane", () => {
    expect(resolveStudioDockPaneId({ studioPaneId: "side", sidePane: pane("side") })).toBe("side");
  });

  it("ignores a hidden side pane", () => {
    expect(resolveStudioDockPaneId({ studioPaneId: "main", sidePane: pane("side", true) })).toBe(
      "main",
    );
  });

  it("falls back to its own pane when the workspace has no side pane", () => {
    expect(resolveStudioDockPaneId({ studioPaneId: "main", sidePane: null })).toBe("main");
  });

  it("reports no dock target when the Studio has no pane", () => {
    expect(resolveStudioDockPaneId({ studioPaneId: null, sidePane: pane("side") })).toBeNull();
  });
});
