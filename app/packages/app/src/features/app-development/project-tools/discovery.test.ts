import { expect, test, vi } from "vitest";
import type { HostApp } from "@getpaseo/protocol/host-apps";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import {
  browsedProjectToolChoice,
  projectToolChoices,
  registerProjectToolChoice,
} from "./discovery";
import { openProjectTool } from "./model";

const app: HostApp = {
  id: "photo",
  name: "Adobe Photoshop 2026",
  target: "/Applications/Adobe Photoshop 2026.app",
};
const context = { files: ["art/poster.psd", "scene.blend"], unity: false, truncated: false };
const source: StreamSource = {
  sourceId: "saved",
  kind: "file",
  title: "Saved editor",
  projectTool: "photoshop",
  projectLaunchTarget: "file",
  documentLaunchAvailable: true,
  launchAvailable: true,
};

test("installed matches use project context, retain multiple versions and respect a preferred choice", () => {
  const newer = {
    ...app,
    id: "newer",
    name: "Adobe Photoshop 2027",
    target: "/Applications/Adobe Photoshop 2027.app",
  };
  const choices = projectToolChoices(
    [],
    [app, newer, { id: "hub", name: "Unity Hub", target: "/Applications/Unity Hub.app" }],
    context,
    "project",
    "installed:newer",
  );
  expect(choices.map((choice) => choice.id)).toEqual(["installed:newer", "installed:photo"]);
  expect(choices[0].files).toEqual(["art/poster.psd"]);
  expect(projectToolChoices([], [app], { ...context, files: [] }, "project")).toEqual([]);
  expect(
    projectToolChoices(
      [],
      [{ id: "unity", name: "Unity", target: "C:\\Unity\\Editor\\Unity.exe" }],
      { ...context, unity: true },
      "project",
    )[0].target,
  ).toBe("project");
});

test("a usable saved profile avoids duplicate suggestions without inheriting another project's assignments", () => {
  expect(
    projectToolChoices([source], [app], context, "project").map((choice) => choice.kind),
  ).toEqual(["saved"]);
  expect(
    projectToolChoices([{ ...source, projectIds: ["other"] }], [app], context, "project").map(
      (choice) => choice.kind,
    ),
  ).toEqual(["installed"]);
  expect(
    projectToolChoices([{ ...source, documentLaunchAvailable: false }], [app], context, "project"),
  ).toHaveLength(2);
});

test("an explicit browsed preference survives missing file matches and retains the chosen installed version", () => {
  const empty = { ...context, files: [] };
  const cad = { ...app, id: "cad", name: "FreeCAD", target: "/Applications/FreeCAD.app" };
  expect(projectToolChoices([], [cad], empty, "project")).toEqual([]);
  expect(projectToolChoices([], [cad], empty, "project", "installed:cad")[0]).toMatchObject({
    id: "installed:cad",
    score: 100,
    target: undefined,
  });
  expect(projectToolChoices([source], [app], empty, "project", "installed:photo")[0]).toMatchObject(
    { id: "installed:photo", target: "file" },
  );
  expect(
    projectToolChoices(
      [],
      [{ ...cad, target: "freecad --run" }],
      empty,
      "project",
      "installed:cad",
    ),
  ).toEqual([]);
});

test("registration waits for the exact published source and reuses saved choices without a write", async () => {
  const choice = projectToolChoices([], [app], context, "project")[0];
  const ports = {
    register: vi.fn(async () => ({ sourceId: "saved" })),
    list: vi
      .fn()
      .mockResolvedValueOnce({ sources: [{ ...source, sourceId: "another" }] })
      .mockResolvedValueOnce({ sources: [source] }),
    wait: vi.fn(async () => {}),
    now: () => 0,
  };
  expect(
    await registerProjectToolChoice(choice, "project", new AbortController().signal, ports),
  ).toEqual(source);
  expect(ports.register).toHaveBeenCalledWith("photo", "project");
  expect(ports.list).toHaveBeenCalledTimes(2);
  const saved = projectToolChoices([source], [], context, "project")[0];
  await registerProjectToolChoice(saved, "project", new AbortController().signal, ports);
  expect(ports.register).toHaveBeenCalledTimes(1);
});

test("late registration after cancellation cannot publish a source or continue toward launch", async () => {
  const abort = new AbortController();
  const ports = {
    register: vi.fn(async () => {
      abort.abort();
      return { sourceId: "saved" };
    }),
    list: vi.fn(),
    wait: vi.fn(),
    now: () => 0,
  };
  await expect(
    registerProjectToolChoice(
      projectToolChoices([], [app], context, "project")[0],
      "project",
      abort.signal,
      ports,
    ),
  ).rejects.toThrow("PROJECT_TOOLS_CANCELLED");
  expect(ports.list).not.toHaveBeenCalled();
});

test("browsing can select a known app without matching filenames or an app-only tool without inventing a document profile", async () => {
  expect(browsedProjectToolChoice(app, { ...context, files: [] })).toMatchObject({
    kind: "installed",
    target: "file",
    files: [],
    score: 0,
  });
  const cad = { ...app, id: "cad", name: "FreeCAD", target: "/Applications/FreeCAD.app" };
  const choice = browsedProjectToolChoice(cad, context)!;
  expect(choice.target).toBeUndefined();
  expect(choice.files).toEqual([]);
  const ports = {
    register: vi.fn(async () => ({ sourceId: "cad-source" })),
    list: vi.fn(async () => ({
      sources: [{ sourceId: "cad-source", kind: "file" as const, title: "FreeCAD" }],
    })),
    wait: vi.fn(async () => {}),
    now: () => 0,
  };
  await expect(
    registerProjectToolChoice(choice, "project", new AbortController().signal, ports),
  ).resolves.toMatchObject({ sourceId: "cad-source" });
  expect(ports.register).toHaveBeenCalledWith("cad", "project", { applicationOnly: true });
  expect(browsedProjectToolChoice({ ...cad, target: "freecad --script" }, context)).toBeNull();
});

test("an application-only browse opens the returned saved app without sending a project document", async () => {
  const choice = browsedProjectToolChoice(
    { id: "cad", name: "FreeCAD", target: "/Applications/FreeCAD.app" },
    context,
  )!;
  const saved: StreamSource = {
    sourceId: "saved-cad",
    kind: "file",
    title: "FreeCAD",
    available: false,
    launchAvailable: true,
  };
  const signal = new AbortController().signal;
  const registeredSource = await registerProjectToolChoice(choice, "project", signal, {
    register: async () => ({ sourceId: "saved-cad" }),
    list: async () => ({ sources: [saved] }),
    now: () => 0,
    wait: async () => {},
  });
  const launch = vi.fn(async () => ({ result: { status: "started" } }));
  const open = vi.fn();
  await openProjectTool({
    source: registeredSource,
    projectId: "project",
    workspaceId: "worktree",
    documentSupported: true,
    signal,
    ports: {
      launch,
      list: async () => ({ sources: [{ ...saved, available: true }] }),
      wait: async () => {},
      now: () => 0,
      open,
    },
  });
  expect(launch).toHaveBeenCalledExactlyOnceWith("saved-cad", undefined);
  expect(open).toHaveBeenCalledExactlyOnceWith({ ...saved, available: true });
});
