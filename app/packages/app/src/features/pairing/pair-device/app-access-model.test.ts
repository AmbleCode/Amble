import { expect, it } from "vitest";
import type { WorkspaceDescriptor } from "@/stores/session-store";
import { groupAppAccess, type AppAccessState } from "./app-access-model";

function workspace(id: string, name: string, project: string, scripts: object[] = []) {
  return [
    id,
    {
      id,
      name,
      title: null,
      projectId: project.toLowerCase(),
      projectDisplayName: project,
      projectCustomName: null,
      projectRootPath: `/sample/${project}`,
      scripts,
    } as unknown as WorkspaceDescriptor,
  ] as const;
}

const target = (workspaceId: string, scriptName: string, extra: object = {}) => ({
  workspaceId,
  scriptName,
  title: scriptName,
  available: true,
  ...extra,
});

const grant = (id: string, workspaceId: string, scriptName: string) => ({
  id,
  label: id,
  workspaceId,
  scriptName,
  launchPolicy: "start-or-attach" as const,
  desktopAccess: false,
});

function state(input: Partial<AppAccessState>): AppAccessState {
  return {
    remotePreview: true,
    targets: [],
    nativeTargets: [],
    devices: [],
    selections: [],
    streamSources: [],
    ...input,
  };
}

const workspaces = new Map([
  workspace("a", "fix-login", "Shop", [
    { scriptName: "web", lifecycle: "running", health: "healthy" },
    { scriptName: "api", lifecycle: "running", health: "unhealthy" },
    { scriptName: "docs", lifecycle: "stopped", health: null },
    { scriptName: "build", lifecycle: "running", health: null },
  ]),
  workspace("b", "dark-mode", "Shop"),
  workspace("c", "main", "Atlas"),
]);

it("groups by project then workspace and puts unknown workspaces last", () => {
  const groups = groupAppAccess(
    state({
      targets: [
        target("gone", "web"),
        target("a", "web"),
        target("b", "web"),
        target("c", "web"),
        target("a", "api"),
      ],
      devices: [grant("phone", "a", "web"), grant("tablet", "b", "web")],
    }),
    workspaces,
  );
  expect(groups.projects.map((project) => project.name)).toEqual(["Atlas", "Shop", ""]);
  const shop = groups.projects[1];
  expect(shop.workspaces.map((entry) => entry.name)).toEqual(["dark-mode", "fix-login"]);
  expect(shop.workspaces[1].apps.map((app) => app.target.title)).toEqual(["api", "web"]);
  expect([shop.appCount, shop.deviceCount]).toEqual([3, 2]);
  expect(shop.workspaces[1].apps[1].devices.map((device) => device.id)).toEqual(["phone"]);
  expect(groups.projects[2].workspaces[0]).toMatchObject({ name: "" });
  expect(groups.otherDevices).toEqual([]);
});

it("reports only the status the host's records support", () => {
  const groups = groupAppAccess(
    state({
      targets: [
        target("a", "web"),
        target("a", "api"),
        target("a", "docs"),
        target("a", "build", { publishedBuild: true }),
        target("a", "old", { available: false }),
        target("b", "web"),
      ],
    }),
    workspaces,
  );
  const statuses = Object.fromEntries(
    groups.projects[0].workspaces.flatMap((entry) =>
      entry.apps.map((app) => [`${app.target.workspaceId}/${app.target.scriptName}`, app.status]),
    ),
  );
  expect(statuses).toEqual({
    "a/web": "running",
    "a/api": "notResponding",
    "a/docs": null,
    "a/build": null,
    "a/old": "unavailable",
    "b/web": null,
  });
});

it("keeps grants for unlisted apps so they can still be revoked", () => {
  const groups = groupAppAccess(
    state({ targets: [target("a", "web")], devices: [grant("phone", "c", "ios")] }),
    workspaces,
  );
  expect(groups.otherDevices).toEqual([expect.objectContaining({ context: "main · Atlas · ios" })]);
  expect(groups.projects[0].deviceCount).toBe(0);
});
