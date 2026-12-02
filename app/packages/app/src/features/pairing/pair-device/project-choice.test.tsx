/** @vitest-environment jsdom */
import React from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { ProjectAccessChoice } from "./project-choice";

const fixture = vi.hoisted(() => ({
  icons: vi.fn(),
  session: { projects: new Map(), workspaces: new Map() },
}));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({ sessions: { host: fixture.session } }),
}));
vi.mock("@/projects/icons", () => ({ useProjectIcons: fixture.icons }));
vi.mock("@/components/project-icon-view", () => ({
  ProjectIconView: (props: { iconDataUri: string | null; initial: string }) => (
    <span data-testid="project-icon" data-icon={props.iconDataUri}>
      {props.initial}
    </span>
  ),
}));
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  fixture.session.projects.clear();
  fixture.session.workspaces.clear();
});

it("uses the same parent project icon for developer and user worktree choices while keeping exact grant IDs", () => {
  fixture.session.projects.set("project", {
    projectId: "project",
    projectDisplayName: "Notes",
    projectRootPath: "/notes",
    projectIconRevision: "rev",
  });
  fixture.session.workspaces.set("worktree", { projectId: "project", projectRootPath: "/notes" });
  fixture.icons.mockReturnValue(new Map([["host:project", "data:image/png;base64,icon"]]));
  const toggle = vi.fn();
  const view = render(
    <>
      <ProjectAccessChoice
        serverId="host"
        id="project"
        projectId="project"
        title="Notes"
        selected={false}
        busy={false}
        testID="developer"
        onToggle={toggle}
      />
      <ProjectAccessChoice
        serverId="host"
        id="worktree:dev"
        workspaceId="worktree"
        title="Notes app"
        selected
        busy={false}
        testID="user"
        onToggle={toggle}
      />
    </>,
  );
  expect(view.getAllByTestId("project-icon").map((icon) => icon.getAttribute("data-icon"))).toEqual(
    ["data:image/png;base64,icon", "data:image/png;base64,icon"],
  );
  expect(
    fixture.icons.mock.calls.every(
      ([input]) =>
        input.projects[0].projectId === "project" && input.projects[0].iconWorkingDir === "/notes",
    ),
  ).toBe(true);
  fireEvent.click(view.getByRole("checkbox", { name: "Notes" }));
  fireEvent.click(view.getByRole("checkbox", { name: "Notes app" }));
  expect(toggle.mock.calls).toEqual([["project"], ["worktree:dev"]]);
  expect(view.getByRole("checkbox", { name: "Notes app" }).getAttribute("aria-checked")).toBe(
    "true",
  );
});

it("keeps a missing icon usable and never resolves another host's project", () => {
  fixture.icons.mockReturnValue(new Map());
  const toggle = vi.fn();
  const view = render(
    <ProjectAccessChoice
      serverId="other"
      id="project"
      projectId="project"
      title="Long project name"
      selected={false}
      busy
      testID="choice"
      onToggle={toggle}
    />,
  );
  expect(fixture.icons).toHaveBeenCalledWith({ projects: [] });
  expect(view.getByTestId("project-icon").textContent).toBe("L");
  fireEvent.click(view.getByRole("checkbox", { name: "Long project name" }));
  expect(toggle).not.toHaveBeenCalled();
});
