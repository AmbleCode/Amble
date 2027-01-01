/** @vitest-environment jsdom */
import { cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { useStartProjects } from "./use-has-no-projects";

const fixture = vi.hoisted(() => ({
  hosts: [] as { serverId: string }[],
  answered: [] as string[],
  projects: [] as unknown[],
  status: "online",
}));
vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => fixture.hosts,
  useHostRuntimeConnectionStatuses: (ids: string[]) =>
    new Map(ids.map((id) => [id, fixture.status])),
}));
vi.mock("@/hooks/use-sidebar-workspaces-list", () => ({
  useSidebarWorkspacesList: () => ({ projects: fixture.projects }),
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

beforeEach(() =>
  Object.assign(fixture, {
    hosts: [{ serverId: "a" }, { serverId: "b" }],
    answered: ["a", "b"],
    projects: [],
    status: "online",
  }),
);
afterEach(cleanup);
const state = () => renderHook(() => useStartProjects()).result.current;

test("is none once every computer has answered with no projects", () => {
  expect(state()).toBe("none");
});
test("is other as soon as a project is listed", () => {
  fixture.answered = [];
  fixture.projects = [{ viewKey: "one" }];
  expect(state()).toBe("other");
});
test("is pending while a computer can still answer, and with no computer yet", () => {
  fixture.answered = ["a"];
  expect(state()).toBe("pending");
  fixture.hosts = [];
  fixture.answered = [];
  expect(state()).toBe("pending");
});
test("does not wait on a computer that cannot be reached", () => {
  fixture.answered = ["a"];
  fixture.status = "offline";
  expect(state()).toBe("other");
});
