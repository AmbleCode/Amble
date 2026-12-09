import { expect, test } from "vitest";
import { selectViewerApps, viewerScriptChoices } from "./app-catalog.js";

test("explicit named builds append beside the unchanged development catalog and deduplicate exact identity", () => {
  const candidates = [
    {
      projectId: "project",
      workspaceId: "workspace",
      kind: "local_checkout",
      title: "Project",
      scripts: [{ type: "service", scriptName: "web" }],
    },
  ];
  const first = {
    workspaceId: "workspace",
    scriptName: "amble-local-publish:first",
    title: "Shared name",
  };
  const second = { ...first, scriptName: "amble-local-publish:second" };
  expect(selectViewerApps(candidates, [first, first, second])).toEqual([
    ...selectViewerApps(candidates),
    { ...first, title: "Shared name · Build" },
    { ...second, title: "Shared name · Build" },
  ]);
});

const task = {
  projectId: "harbor",
  workspaceId: "tests",
  kind: "worktree",
  title: "harbor-kitchen",
  scripts: [{ type: "service", scriptName: "preview" }],
};
test("explicit workspace choices list named service scripts while the launcher retains its preferred app", () => {
  const candidate = {
    ...task,
    scripts: [
      { type: "service", scriptName: "web" },
      { type: "service", scriptName: "mobile-web" },
      { type: "task", scriptName: "test" },
    ],
  };
  expect(viewerScriptChoices([candidate])).toEqual([
    { workspaceId: "tests", scriptName: "web", title: "web" },
    { workspaceId: "tests", scriptName: "mobile-web", title: "mobile-web" },
  ]);
  expect(selectViewerApps([candidate])).toEqual([
    { workspaceId: "tests", scriptName: "web", title: "harbor-kitchen" },
  ]);
});

test("lists apps once, prefers the primary checkout and preserves distinct same-name projects", () => {
  expect(
    selectViewerApps([
      task,
      { ...task, workspaceId: "main", kind: "local_checkout" },
      { ...task, projectId: "another-harbor", workspaceId: "other" },
    ]),
  ).toEqual([
    { workspaceId: "main", scriptName: "preview", title: "harbor-kitchen" },
    { workspaceId: "other", scriptName: "preview", title: "harbor-kitchen" },
  ]);
});

test("keeps a prepared worktree when the primary checkout cannot launch", () => {
  expect(
    selectViewerApps([task, { ...task, workspaceId: "main", kind: "local_checkout", scripts: [] }]),
  ).toEqual([{ workspaceId: "tests", scriptName: "preview", title: "harbor-kitchen" }]);
});

test("selects the preview service without sharing every backend service", () => {
  expect(
    selectViewerApps([
      {
        ...task,
        scripts: [
          { type: "service", scriptName: "database" },
          { type: "service", scriptName: "preview" },
        ],
      },
    ])[0]?.scriptName,
  ).toBe("preview");
  expect(
    selectViewerApps([
      {
        ...task,
        scripts: [
          { type: "service", scriptName: "database" },
          { type: "service", scriptName: "worker" },
        ],
      },
    ]),
  ).toEqual([]);
});

test("selects AmbleCode's mobile service beside its backend", () => {
  expect(
    selectViewerApps([
      {
        ...task,
        scripts: [
          { type: "service", scriptName: "backend" },
          { type: "service", scriptName: "mobile" },
        ],
      },
    ])[0]?.scriptName,
  ).toBe("mobile");
});

test("a service the host marks as not an app is neither a sharing choice nor the launcher app", () => {
  const candidate = {
    ...task,
    scripts: [
      { type: "service", scriptName: "backend", previewApp: false as const },
      { type: "service", scriptName: "frontend" },
    ],
  };
  expect(viewerScriptChoices([candidate]).map((choice) => choice.scriptName)).toEqual(["frontend"]);
  expect(selectViewerApps([candidate]).map((app) => app.scriptName)).toEqual(["frontend"]);
  // A host that sends no marker keeps listing every service.
  const unmarked = { ...candidate, scripts: [{ type: "service", scriptName: "backend" }] };
  expect(viewerScriptChoices([unmarked]).map((choice) => choice.scriptName)).toEqual(["backend"]);
  const onlyBackend = { ...candidate, scripts: [candidate.scripts[0]] };
  expect(viewerScriptChoices([onlyBackend])).toEqual([]);
  expect(selectViewerApps([onlyBackend])).toEqual([]);
});
