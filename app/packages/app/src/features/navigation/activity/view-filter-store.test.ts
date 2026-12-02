import { beforeEach, describe, expect, it, vi } from "vitest";
import { activityProjectKey } from "./model";
import { EMPTY_ACTIVITY_VIEW_FILTER } from "./view-filter";
import { migrateActivityViewFilterState, useActivityViewFilter } from "./view-filter-store";

vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn().mockResolvedValue(null),
    setItem: vi.fn().mockResolvedValue(undefined),
    removeItem: vi.fn().mockResolvedValue(undefined),
  },
}));

const SERVER_A = "host-a";
const SERVER_B = "host-b";
const PROJECT_A = activityProjectKey(SERVER_A, "project-a");

function state() {
  return useActivityViewFilter.getState();
}

beforeEach(() => {
  useActivityViewFilter.setState({ ...EMPTY_ACTIVITY_VIEW_FILTER });
});

describe("activity view filter store", () => {
  it("clears the project when the computer changes, so the old scope cannot narrow the new one", () => {
    state().selectProject(PROJECT_A);
    expect(state().projectKey).toBe(PROJECT_A);

    state().selectComputer(SERVER_B);

    expect(state()).toMatchObject({ serverId: SERVER_B, projectKey: null });
  });

  it("keeps the state object when the same computer is selected with no project", () => {
    state().selectComputer(SERVER_A);
    const before = state();

    state().selectComputer(SERVER_A);

    expect(state()).toBe(before);
  });

  it("sets a project and is identity-preserving for the same project", () => {
    state().selectProject(PROJECT_A);
    const before = state();

    state().selectProject(PROJECT_A);

    expect(state()).toBe(before);
    expect(state().projectKey).toBe(PROJECT_A);
  });

  it("applies a deep-link scope atomically", () => {
    state().applyScope({ serverId: SERVER_A, projectKey: PROJECT_A });

    expect(state()).toMatchObject({ serverId: SERVER_A, projectKey: PROJECT_A });
  });

  it("clears both facets", () => {
    state().applyScope({ serverId: SERVER_A, projectKey: PROJECT_A });

    state().clear();

    expect(state()).toMatchObject(EMPTY_ACTIVITY_VIEW_FILTER);
  });

  it("drops a computer that left the host list and its project", () => {
    state().applyScope({ serverId: SERVER_A, projectKey: PROJECT_A });

    state().reconcile([SERVER_B]);

    expect(state()).toMatchObject(EMPTY_ACTIVITY_VIEW_FILTER);
  });

  it("does not wipe a stored filter before any computer has hydrated", () => {
    state().applyScope({ serverId: SERVER_A, projectKey: PROJECT_A });
    const before = state();

    state().reconcile([]);

    expect(state()).toBe(before);
  });

  it("keeps the state object when a reconcile changes nothing", () => {
    state().applyScope({ serverId: SERVER_A, projectKey: PROJECT_A });
    const before = state();

    state().reconcile([SERVER_A, SERVER_B]);

    expect(state()).toBe(before);
  });

  it("reads a valid persisted filter and falls back to every computer for rejected state", () => {
    expect(migrateActivityViewFilterState({ serverId: SERVER_A, projectKey: PROJECT_A })).toEqual({
      serverId: SERVER_A,
      projectKey: PROJECT_A,
      workspaceId: null,
    });
    expect(migrateActivityViewFilterState({ serverId: 7, projectKey: PROJECT_A })).toEqual(
      EMPTY_ACTIVITY_VIEW_FILTER,
    );
    expect(migrateActivityViewFilterState(null)).toEqual(EMPTY_ACTIVITY_VIEW_FILTER);
  });
});

it("stores exact workspace scope and broadens it when a project or computer is selected", () => {
  const scope = { serverId: SERVER_A, projectKey: PROJECT_A, workspaceId: "ws-a" };
  state().applyScope(scope);
  expect(state()).toMatchObject(scope);
  const before = state();
  state().applyScope(scope);
  expect(state()).toBe(before);
  state().selectProject(PROJECT_A);
  expect(state()).toMatchObject({ ...scope, workspaceId: null });
  state().applyScope(scope);
  state().selectComputer(SERVER_A);
  expect(state()).toMatchObject({ serverId: SERVER_A, projectKey: null, workspaceId: null });
});

it("clears only workspace scope and preserves older stored computer/project preferences", () => {
  const scope = { serverId: SERVER_A, projectKey: PROJECT_A, workspaceId: "ws-a" };
  state().applyScope(scope);
  state().clearWorkspace();
  expect(state()).toMatchObject({ ...scope, workspaceId: null });
  expect(migrateActivityViewFilterState(scope)).toEqual(scope);
  expect(migrateActivityViewFilterState({ serverId: SERVER_A, projectKey: PROJECT_A })).toEqual({
    serverId: SERVER_A,
    projectKey: PROJECT_A,
    workspaceId: null,
  });
});
