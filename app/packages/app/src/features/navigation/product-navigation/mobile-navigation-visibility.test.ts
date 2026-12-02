import { describe, expect, it } from "vitest";
import { isStudioAgentRoute, shouldShowMobileNavigation } from "./mobile-navigation-visibility";

const base = {
  isCompactLayout: true,
  chromeEnabled: true,
  isWorkspaceFocusModeEnabled: false,
  mobilePanel: "agent" as const,
  pathname: "/h/local/workspace/L3JlcG8",
};

describe("isStudioAgentRoute", () => {
  it("accepts workspace and full-screen agent routes", () => {
    expect(isStudioAgentRoute("/h/local/workspace/L3JlcG8")).toBe(true);
    expect(isStudioAgentRoute("/h/local/agent/agent-1")).toBe(true);
  });

  it("rejects the Library and the other host routes", () => {
    for (const pathname of [
      "/open-project",
      "/h/local/open-project",
      "/new",
      "/sessions",
      "/schedules",
      "/activity",
      "/settings",
      "/h/local/settings",
      "/",
    ]) {
      expect(isStudioAgentRoute(pathname), pathname).toBe(false);
    }
  });
});

describe("shouldShowMobileNavigation", () => {
  it("shows the dock only on the Studio/Agent pane", () => {
    expect(shouldShowMobileNavigation(base)).toBe(true);
  });

  it("hides the dock on the Library route", () => {
    expect(shouldShowMobileNavigation({ ...base, pathname: "/h/local/open-project" })).toBe(false);
    expect(shouldShowMobileNavigation({ ...base, pathname: "/open-project" })).toBe(false);
  });

  it("hides the dock while the Files overlay or the agent list is open", () => {
    expect(shouldShowMobileNavigation({ ...base, mobilePanel: "file-explorer" })).toBe(false);
    expect(shouldShowMobileNavigation({ ...base, mobilePanel: "agent-list" })).toBe(false);
  });

  it("hides the dock off compact, in focus mode or without chrome", () => {
    expect(shouldShowMobileNavigation({ ...base, isCompactLayout: false })).toBe(false);
    expect(shouldShowMobileNavigation({ ...base, isWorkspaceFocusModeEnabled: true })).toBe(false);
    expect(shouldShowMobileNavigation({ ...base, chromeEnabled: false })).toBe(false);
  });
});
