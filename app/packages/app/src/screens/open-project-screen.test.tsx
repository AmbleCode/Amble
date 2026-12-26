/** @vitest-environment jsdom */
import React from "react";
import { cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { SidebarProjectEntry } from "@/hooks/use-sidebar-workspaces-list";
import { OpenProjectScreen } from "./open-project-screen";

const fixture = vi.hoisted(() => ({
  hosts: [] as { serverId: string }[],
  answered: [] as string[],
  projects: [] as unknown[],
  hostFilters: null as readonly string[] | null,
}));
vi.mock("@/runtime/host-runtime", () => ({ useHosts: () => fixture.hosts }));
vi.mock("@/hooks/use-sidebar-workspaces-list", () => ({
  useSidebarWorkspacesList: ({ hostFilters }: { hostFilters: readonly string[] }) => {
    fixture.hostFilters = hostFilters;
    return { projects: fixture.projects as SidebarProjectEntry[] };
  },
}));
vi.mock("@/stores/session-store-hooks", () => ({
  useHydratedWorkspaceServerIds: () => fixture.answered,
}));
vi.mock("@/stores/session-store", () => ({ useSessionStore: () => [] }));
vi.mock("@/features/navigation/library/directory-selection", () => ({
  createLibraryDirectorySelector: () => () => [],
}));
vi.mock("@/features/navigation/library/model", () => ({
  botsOnlyWorkspaceKeys: () => new Set(),
  withoutBotsWorkspaces: (projects: unknown[]) => projects,
}));
vi.mock("@/features/navigation/library", () => ({
  LibraryScreen: () => <div data-testid="library" />,
}));
vi.mock("@/features/navigation/start-screen/start-tiles", () => ({
  StartTiles: () => <div data-testid="tiles" />,
}));
vi.mock("@/components/headers/menu-header", () => ({ MenuHeader: () => null }));
vi.mock("react-i18next", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

beforeEach(() => {
  fixture.hosts = [{ serverId: "a" }, { serverId: "b" }];
  fixture.answered = ["a", "b"];
  fixture.projects = [];
});
afterEach(cleanup);

function shown(): string[] {
  const view = render(<OpenProjectScreen />);
  return ["tiles", "library"].filter((id) => view.queryByTestId(id));
}

test("shows the start tiles when every computer has answered with no projects", () => {
  expect(shown()).toEqual(["tiles"]);
  expect(fixture.hostFilters).toEqual([]);
});

test("shows the Library once there is a project", () => {
  fixture.projects = [{ viewKey: "one" }];
  expect(shown()).toEqual(["library"]);
});

test("does not show the tiles while a computer has not answered", () => {
  fixture.answered = ["a"];
  expect(shown()).toEqual(["library"]);
});

test("leaves a client with no computer on the Library", () => {
  fixture.hosts = [];
  fixture.answered = [];
  expect(shown()).toEqual(["library"]);
});
