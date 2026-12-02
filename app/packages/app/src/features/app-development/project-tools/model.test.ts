import { expect, test, vi } from "vitest";
import type { StreamSource } from "@getpaseo/protocol/remote-desktop";
import {
  inspectProjectTools,
  openProjectTool,
  recommendProjectTools,
  type NativeToolLaunchPorts,
} from "./model";
import { launchPreset, openLaunchDraft, parseLaunchDraft } from "./profiles";

const photoshop: StreamSource = {
  sourceId: "photoshop",
  kind: "file",
  title: "Photoshop",
  projectTool: "photoshop",
  projectLaunchTarget: "file",
  projectFileExtensions: [".psd", ".psb"],
  available: false,
  launchAvailable: true,
  documentLaunchAvailable: true,
};
const unity: StreamSource = {
  sourceId: "unity",
  kind: "file",
  title: "Unity",
  projectTool: "unity",
  projectLaunchTarget: "project",
  launchAvailable: true,
  documentLaunchAvailable: true,
};
test("context uses bounded Explorer names and skips generated/hidden directories", async () => {
  const list = vi.fn(async (path: string) => ({
    entries:
      path === "."
        ? [
            { name: "Assets", path: "Assets", kind: "directory" as const },
            { name: "ProjectSettings", path: "ProjectSettings", kind: "directory" as const },
            { name: "Library", path: "Library", kind: "directory" as const },
            { name: ".private", path: ".private", kind: "directory" as const },
          ]
        : [{ name: "poster.PSD", path: `${path}/poster.PSD`, kind: "file" as const }],
  }));
  const context = await inspectProjectTools(list, new AbortController().signal);
  expect(context.unity).toBe(true);
  expect(list.mock.calls.map(([path]) => path)).toEqual([".", "Assets", "ProjectSettings"]);
  const result = recommendProjectTools(
    [photoshop, unity, { ...photoshop, sourceId: "other", projectIds: ["private"] }],
    context,
    "project",
  );
  expect(result.map(({ source }) => source.sourceId)).toEqual(["unity", "photoshop"]);
  expect(result[1].files).toContain("Assets/poster.PSD");
  expect(
    recommendProjectTools([photoshop, unity], context, "project", "photoshop")[0].source.sourceId,
  ).toBe("photoshop");
});
test("context discovery stops at its budget and rejects canceled reads", async () => {
  const entries = Array.from({ length: 1000 }, (_, index) => ({
    name: `file-${index}.psd`,
    path: `file-${index}.psd`,
    kind: "file" as const,
  }));
  const context = await inspectProjectTools(
    async () => ({ entries }),
    new AbortController().signal,
  );
  expect(context.files).toHaveLength(512);
  expect(context.truncated).toBe(true);
  const controller = new AbortController();
  await expect(
    inspectProjectTools(async () => {
      controller.abort();
      return { entries };
    }, controller.signal),
  ).rejects.toThrow("PROJECT_TOOLS_CANCELLED");
});
test("presets create argument arrays and partial edits never submit an old profile", () => {
  expect(parseLaunchDraft(launchPreset("unity")).projectLaunch).toEqual({
    target: "project",
    arguments: ["-projectPath", "{project}"],
  });
  expect(parseLaunchDraft(launchPreset("photoshop")).projectLaunch).toEqual({
    target: "file",
    arguments: ["{file}"],
    extensions: [".psd", ".psb"],
  });
  expect(parseLaunchDraft(launchPreset("soma"))).toEqual({ projectTool: "soma", error: null });
  const saved = openLaunchDraft({
    projectTool: "custom",
    projectLaunch: { target: "file", arguments: ["--open", "{file}"], extensions: [".custom"] },
  });
  expect(parseLaunchDraft(saved).projectLaunch?.arguments).toEqual(["--open", "{file}"]);
  expect(parseLaunchDraft({ ...saved, arguments: "--open\n{fil" }).projectLaunch).toBeUndefined();
  expect(parseLaunchDraft({ ...saved, arguments: "--open={file}" }).error).not.toBeNull();
  expect(parseLaunchDraft({ ...saved, extensions: "*.psd" }).error).not.toBeNull();
});
function ports(): NativeToolLaunchPorts {
  return {
    launch: vi.fn(async () => ({ result: { status: "started" } })),
    list: vi.fn(async () => ({
      sources: [
        { ...photoshop, available: true },
        { ...unity, available: true },
      ],
    })),
    wait: vi.fn(async () => {}),
    now: () => 0,
    open: vi.fn(),
  };
}
test("file launch retains exact project, worktree and document then opens only its app viewer", async () => {
  const io = ports();
  await openProjectTool({
    source: photoshop,
    projectId: "project",
    workspaceId: "worktree",
    relativePath: "design/poster.psd",
    documentSupported: true,
    signal: new AbortController().signal,
    ports: io,
  });
  expect(io.launch).toHaveBeenCalledWith("photoshop", {
    projectId: "project",
    workspaceId: "worktree",
    relativePath: "design/poster.psd",
  });
  expect(io.open).toHaveBeenCalledWith(expect.objectContaining({ sourceId: "photoshop" }));
});
test("project folder launch omits file and never treats an open application as an opened project", async () => {
  const io = ports();
  await openProjectTool({
    source: { ...unity, available: true },
    projectId: "project",
    documentSupported: true,
    signal: new AbortController().signal,
    ports: io,
  });
  expect(io.launch).toHaveBeenCalledWith("unity", { projectId: "project" });
});
test("unsupported, missing-file, revoked and canceled launches do not open a viewer", async () => {
  const io = ports();
  const input = {
    source: photoshop,
    projectId: "project",
    documentSupported: false,
    signal: new AbortController().signal,
    ports: io,
  };
  await expect(openProjectTool(input)).rejects.toThrow("STREAM_UNAVAILABLE");
  await expect(openProjectTool({ ...input, documentSupported: true })).rejects.toThrow(
    "PROJECT_TOOL_FILE_REQUIRED",
  );
  expect(io.launch).not.toHaveBeenCalled();
  const controller = new AbortController();
  io.launch = vi.fn(async () => {
    controller.abort();
    return { result: { status: "started" } };
  });
  await expect(
    openProjectTool({
      ...input,
      documentSupported: true,
      relativePath: "poster.psd",
      signal: controller.signal,
    }),
  ).rejects.toThrow("PROJECT_TOOLS_CANCELLED");
  expect(io.open).not.toHaveBeenCalled();
  io.launch = vi.fn(async () => ({ result: { status: "started" } }));
  io.list = vi.fn(async () => ({ sources: [] }));
  await expect(
    openProjectTool({ ...input, documentSupported: true, relativePath: "poster.psd" }),
  ).rejects.toThrow("STREAM_REVOKED");
});
