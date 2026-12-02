import { describe, expect, it } from "vitest";
import {
  migrateMobileHostSelectionState,
  nextMobileHostSelection,
  resolveMobileHostSelection,
  resolveMobileHostSelections,
} from "../../../stores/mobile-host-selection-store";
import { selectDeveloperWorkspaceFromHosts } from "./developer-selection";
import { shouldResolveSidebarHostBadges } from "../../../hooks/use-sidebar-workspaces-list";

describe("resolveMobileHostSelection", () => {
  it("defaults to the only linked host", () => {
    expect(resolveMobileHostSelection(null, ["local"])).toBe("local");
  });

  it("keeps an explicit selection when several hosts are linked", () => {
    expect(resolveMobileHostSelection("remote", ["local", "remote"])).toBe("remote");
  });

  it("moves to an available host when the selected host is removed", () => {
    expect(resolveMobileHostSelection("old", ["local", "remote"])).toBe("local");
  });
});

describe("resolveMobileHostSelections", () => {
  it("two hosts stay selected together", () => {
    expect(resolveMobileHostSelections(["local", "remote"], ["local", "remote"])).toEqual([
      "local",
      "remote",
    ]);
  });

  it("the chosen set persists across reconciles", () => {
    expect(resolveMobileHostSelections(["remote"], ["local", "remote"])).toEqual(["remote"]);
  });

  it("prunes a removed host but keeps the rest", () => {
    expect(resolveMobileHostSelections(["local", "old"], ["local", "remote"])).toEqual(["local"]);
  });

  it("falls back to every linked host when the whole set is gone", () => {
    expect(resolveMobileHostSelections(["old"], ["local", "remote"])).toEqual(["local", "remote"]);
  });

  it("defaults to every linked host on cold start", () => {
    expect(resolveMobileHostSelections([], ["local", "remote"])).toEqual(["local", "remote"]);
  });
});

describe("nextMobileHostSelection", () => {
  it("returns null when a reconcile would not change the selection", () => {
    expect(nextMobileHostSelection(["local", "remote"], ["local", "remote"])).toBeNull();
    expect(nextMobileHostSelection(["remote"], ["local", "remote"])).toBeNull();
  });

  it("returns the resolved selection only when it actually changes", () => {
    expect(nextMobileHostSelection(["local", "old"], ["local", "remote"])).toEqual(["local"]);
    expect(nextMobileHostSelection([], ["local", "remote"])).toEqual(["local", "remote"]);
  });
});

describe("migrateMobileHostSelectionState", () => {
  it("keeps a persisted multi-select set", () => {
    expect(migrateMobileHostSelectionState({ serverIds: ["a", "b"] })).toEqual({
      serverIds: ["a", "b"],
    });
  });

  it("migrates the legacy single serverId", () => {
    expect(migrateMobileHostSelectionState({ serverId: "a" })).toEqual({ serverIds: ["a"] });
  });
});

describe("selectDeveloperWorkspaceFromHosts", () => {
  const remembered = { serverId: "host-a", workspaceId: "project-a" };
  const other = { serverId: "host-a", workspaceId: "project-b" };
  const remote = { serverId: "host-b", workspaceId: "project-a" };

  it("keeps the remembered project when its host stays selected", () => {
    expect(
      selectDeveloperWorkspaceFromHosts(["host-a", "host-b"], remembered, [other, remembered]),
    ).toEqual(remembered);
  });

  it("never reuses a workspace from a deselected host", () => {
    expect(selectDeveloperWorkspaceFromHosts(["host-b"], remembered, [remembered, remote])).toEqual(
      remote,
    );
    expect(selectDeveloperWorkspaceFromHosts(["host-b"], remembered, [remembered])).toBeNull();
  });

  it("shows hosts from every selected device", () => {
    expect(
      selectDeveloperWorkspaceFromHosts(["host-a", "host-b"], null, [remembered, remote]),
    ).toEqual(remembered);
  });
});

describe("shouldResolveSidebarHostBadges", () => {
  it("shows the host line whenever the host item is on", () => {
    expect(shouldResolveSidebarHostBadges({ hostItemEnabled: true })).toBe(true);
  });

  it("stays off when the host item is disabled", () => {
    expect(shouldResolveSidebarHostBadges({ hostItemEnabled: false })).toBe(false);
  });
});
