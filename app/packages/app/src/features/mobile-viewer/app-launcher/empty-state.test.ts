import { describe, expect, it } from "vitest";
import { resolveLauncherEmptyState } from "./empty-state";

const NONE = { kind: "none" };
const base = {
  visibleAppCount: 0,
  isInitialLoad: false,
  preferencesReady: true,
  preparedAppCount: 0,
};

describe("resolveLauncherEmptyState", () => {
  it("shows nothing while projects are on screen", () => {
    expect(resolveLauncherEmptyState({ ...base, visibleAppCount: 2, preparedAppCount: 2 })).toEqual(
      NONE,
    );
  });

  it("calls the prepared-projects message only when nothing is prepared", () => {
    expect(resolveLauncherEmptyState(base)).toEqual({
      kind: "no-prepared-projects",
      message: "Projects appear here after a workspace has been prepared for mobile development.",
    });
  });

  it("separates a deselected catalog from an unprepared host", () => {
    expect(resolveLauncherEmptyState({ ...base, preparedAppCount: 2 })).toEqual({
      kind: "no-selected-projects",
      message: "No projects selected. Choose projects to add them to this launcher.",
    });
  });

  it("prefers the loading message until the catalog and preferences settle", () => {
    expect(resolveLauncherEmptyState({ ...base, isInitialLoad: true })).toEqual({
      kind: "loading",
      message: "Loading projects...",
    });
    expect(resolveLauncherEmptyState({ ...base, preferencesReady: false })).toEqual({
      kind: "loading",
      message: "Loading projects...",
    });
  });
});
