import { describe, expect, it } from "vitest";
import {
  belongsInWorking,
  libraryGroupMode,
  useLibraryView,
  workspaceActivityLabel,
} from "./library-view";

describe("library presentation", () => {
  it("does not mistake idle agent state for preview health", () => {
    expect(workspaceActivityLabel("done")).toBeNull();
    expect(workspaceActivityLabel("failed")).toBe("Failed");
  });
  it("shows concise status while an agent is working", () => {
    expect(workspaceActivityLabel("running")).toBe("Working");
  });
  it("restores saved grouping after transient Working selection", () => {
    for (const saved of ["project", "status"] as const) {
      useLibraryView.getState().setView("working");
      expect(libraryGroupMode(useLibraryView.getState().view, saved)).toBe("status");
      useLibraryView.getState().setView("library");
      expect(libraryGroupMode(useLibraryView.getState().view, saved)).toBe(saved);
    }
  });
  it("includes agent attention and running services but excludes completed idle work", () => {
    expect(belongsInWorking({ statusBucket: "done", hasRunningScripts: false })).toBe(false);
    expect(belongsInWorking({ statusBucket: "done", hasRunningScripts: true })).toBe(true);
    for (const statusBucket of ["needs_input", "attention", "failed", "running"] as const) {
      expect(belongsInWorking({ statusBucket, hasRunningScripts: false })).toBe(true);
    }
  });
});
