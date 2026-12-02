import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { SidebarWorkspaceTrailingContent, hasSidebarWorkspaceTrailing } from "./index";
import type { SidebarWorkspaceEntry } from "@/hooks/use-sidebar-workspaces-list";

vi.mock("@/hooks/use-settings", () => ({
  useAppSettings: () => ({ settings: { sidebarWorkspaceTrailing: "diff" } }),
}));

test("separate workspaces retain visible change counts and the none preference hides them", async () => {
  vi.stubGlobal("React", React);
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const workspaces = [
    { workspaceId: "main", diffStat: { additions: 3, deletions: 1 }, statusEnteredAt: null },
    { workspaceId: "worktree", diffStat: { additions: 17, deletions: 9 }, statusEnteredAt: null },
  ] as SidebarWorkspaceEntry[];
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const render = (trailing: "diff" | "none") =>
    root.render(
      <>
        {workspaces.map((workspace) => (
          <section key={workspace.workspaceId} data-workspace={workspace.workspaceId}>
            {hasSidebarWorkspaceTrailing({ workspace, trailing }) ? (
              <SidebarWorkspaceTrailingContent
                workspace={workspace}
                trailing={trailing}
                backdrop="surfaceSidebar"
              />
            ) : null}
          </section>
        ))}
      </>,
    );
  try {
    await act(async () => render("diff"));
    expect(container.querySelector('[data-workspace="main"]')?.textContent).toBe("+3-1");
    expect(container.querySelector('[data-workspace="worktree"]')?.textContent).toBe("+17-9");
    await act(async () => render("none"));
    expect(container.textContent).toBe("");
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
