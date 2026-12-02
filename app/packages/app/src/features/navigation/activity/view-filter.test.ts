import { describe, expect, it } from "vitest";
import { activityProjectKey } from "./model";
import {
  activityProjectServerId,
  EMPTY_ACTIVITY_VIEW_FILTER,
  isActiveActivityViewFilter,
  nextActivityViewFilter,
  resolveActivityViewFilter,
} from "./view-filter";

const SERVER_A = "host-a";
const SERVER_B = "host-b";
const PROJECT_A = activityProjectKey(SERVER_A, "project-a");
const PROJECT_B = activityProjectKey(SERVER_B, "project-b");

describe("activity view filter identity", () => {
  it("reads the computer out of a project key, never from a label", () => {
    expect(activityProjectServerId(PROJECT_A)).toBe(SERVER_A);
    expect(activityProjectServerId(PROJECT_B)).toBe(SERVER_B);
  });

  it("rejects a key that carries no host part", () => {
    expect(activityProjectServerId("project-a")).toBeNull();
    expect(activityProjectServerId("")).toBeNull();
    expect(activityProjectServerId("\u0000project-a")).toBeNull();
  });

  it("is active when either facet is set", () => {
    expect(isActiveActivityViewFilter(EMPTY_ACTIVITY_VIEW_FILTER)).toBe(false);
    expect(isActiveActivityViewFilter({ serverId: SERVER_A, projectKey: null })).toBe(true);
    expect(isActiveActivityViewFilter({ serverId: null, projectKey: PROJECT_A })).toBe(true);
  });
});

describe("resolveActivityViewFilter", () => {
  it("keeps a selection whose computer still exists", () => {
    expect(
      resolveActivityViewFilter(
        { serverId: SERVER_A, projectKey: PROJECT_A },
        {
          serverIds: [SERVER_A, SERVER_B],
        },
      ),
    ).toEqual({ serverId: SERVER_A, projectKey: PROJECT_A, workspaceId: null });
  });

  it("drops a removed computer and the project chosen on it", () => {
    expect(
      resolveActivityViewFilter(
        { serverId: SERVER_A, projectKey: PROJECT_A },
        { serverIds: [SERVER_B] },
      ),
    ).toEqual(EMPTY_ACTIVITY_VIEW_FILTER);
  });

  it("drops a project that belongs to a different computer than the selected one", () => {
    expect(
      resolveActivityViewFilter(
        { serverId: SERVER_A, projectKey: PROJECT_B },
        { serverIds: [SERVER_A, SERVER_B] },
      ),
    ).toEqual({ serverId: SERVER_A, projectKey: null, workspaceId: null });
  });

  it("keeps a project scoped by key while every computer is selected", () => {
    expect(
      resolveActivityViewFilter(
        { serverId: null, projectKey: PROJECT_A },
        { serverIds: [SERVER_A] },
      ),
    ).toEqual({ serverId: null, projectKey: PROJECT_A, workspaceId: null });
  });
});

describe("nextActivityViewFilter", () => {
  it("returns null when a reconcile changes nothing, so callers keep the state object", () => {
    expect(
      nextActivityViewFilter(
        { serverId: SERVER_A, projectKey: PROJECT_A },
        {
          serverIds: [SERVER_A, SERVER_B],
        },
      ),
    ).toBeNull();
  });

  it("returns the reconciled filter when a computer disappeared", () => {
    expect(
      nextActivityViewFilter(
        { serverId: SERVER_A, projectKey: PROJECT_A },
        { serverIds: [SERVER_B] },
      ),
    ).toEqual(EMPTY_ACTIVITY_VIEW_FILTER);
  });
});

it("retains workspace scope on its host and drops it with a removed or missing host", () => {
  const filter = { serverId: SERVER_A, projectKey: null, workspaceId: "same-workspace" };
  expect(resolveActivityViewFilter(filter, { serverIds: [SERVER_A, SERVER_B] })).toEqual(filter);
  expect(resolveActivityViewFilter(filter, { serverIds: [SERVER_B] })).toEqual(
    EMPTY_ACTIVITY_VIEW_FILTER,
  );
  expect(
    resolveActivityViewFilter({ ...filter, serverId: null }, { serverIds: [SERVER_A] }),
  ).toEqual(EMPTY_ACTIVITY_VIEW_FILTER);
});
