import { expect, test } from "vitest";
import type { WorkspaceDescriptor } from "@/stores/session-store";
import { workspaceCatalogChoices, workspaceToolNotice } from "./catalog-model";

const owner = {
  permissions: ["workspace.read", "workspace.write", "daemon.manage"],
  features: {
    workspaceBoard: true,
    workspaceEnvironments: true,
    workspaceCleanup: true,
  },
};

test("workspace tools distinguish connection, authority, capability and explicit scope", () => {
  expect(workspaceToolNotice("board", owner, false, true)).toMatch(/Reconnect/);
  expect(workspaceToolNotice("board", undefined, true, true)).toMatch(/Loading/);
  const appOnly = { ...owner, permissions: ["workspace.read", "workspace.write"] };
  expect(workspaceToolNotice("board", appOnly, true, true)).toBeNull();
  for (const tool of ["environments", "cleanup"] as const)
    expect(workspaceToolNotice(tool, appOnly, true, true)).toMatch(/Full Access/);
  expect(
    workspaceToolNotice("board", { ...owner, permissions: ["workspace.read"] }, true, true),
  ).toMatch(/access/);
  expect(workspaceToolNotice("board", { ...owner, features: {} }, true, true)).toMatch(
    /Unavailable/,
  );
  expect(workspaceToolNotice("board", owner, true, false)).toMatch(/Select a workspace/);
  expect(workspaceToolNotice("board", owner, true, true)).toBeNull();
});

test("workspace picker excludes other projects, background and archiving records without selecting a default", () => {
  const workspace: WorkspaceDescriptor = {
    id: "work",
    projectId: "project",
    projectDisplayName: "Project",
    projectRootPath: "/project",
    workspaceDirectory: "/project",
    projectKind: "git",
    workspaceKind: "local_checkout",
    name: "Work",
    status: "done",
    statusEnteredAt: null,
    createdAt: null,
    lastUserMessageAt: null,
    archivingAt: null,
    diffStat: null,
    scripts: [],
  };
  const choices = workspaceCatalogChoices(
    [
      workspace,
      { ...workspace, id: "foreign", projectId: "other" },
      { ...workspace, id: "background", background: true },
      { ...workspace, id: "archiving", archivingAt: "2026-10-21T00:00:00Z" },
    ],
    new Set(["project"]),
  );
  expect(choices.map((choice) => choice.id)).toEqual(["work"]);
  expect(workspaceCatalogChoices([workspace], new Set())).toEqual([]);
});
