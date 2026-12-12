/** @vitest-environment jsdom */
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useDetectedPreviewLayout } from "./use-preview-layout";
const fixture = vi.hoisted(() => ({
  readFile: vi.fn(),
  listDirectory: vi.fn(),
  projectId: "project-a",
  directory: "/project",
  scripts: [] as { type: string }[],
}));
const client = { readFile: fixture.readFile, listDirectory: fixture.listDirectory };
vi.mock("@/runtime/host-runtime", () => ({ useHostRuntimeClient: () => client }));
vi.mock("@/stores/session-store-hooks", () => ({
  useWorkspace: () => ({ projectId: fixture.projectId, scripts: fixture.scripts }),
  useWorkspaceDirectory: () => fixture.directory,
}));
beforeEach(() => {
  fixture.readFile.mockReset();
  fixture.listDirectory.mockReset();
  fixture.listDirectory.mockResolvedValue({ entries: [] });
  fixture.projectId = "project-a";
  fixture.scripts = [{ type: "service" }];
});
afterEach(cleanup);
const bytes = (value: string) => ({ bytes: new TextEncoder().encode(value) });
it("uses only the authorized package manifest and shows Script while loading", async () => {
  fixture.readFile.mockResolvedValue(bytes('{"dependencies":{"expo":"52"}}'));
  const hook = renderHook(() =>
    useDetectedPreviewLayout({ serverId: "host-a", workspaceId: "workspace-a" }),
  );
  expect(hook.result.current.layout).toBeNull();
  await waitFor(() => expect(hook.result.current.layout).toBe("both"));
  expect(fixture.readFile).toHaveBeenCalledWith("/project", "package.json");
  expect(fixture.readFile).toHaveBeenCalledTimes(1);
});
it("ignores a late response after changing workspace or project at the same directory", async () => {
  let resolveOld!: (value: ReturnType<typeof bytes>) => void;
  fixture.readFile
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveOld = resolve;
        }),
    )
    .mockResolvedValueOnce(bytes('{"dependencies":{"react":"19"}}'));
  const hook = renderHook(
    ({ workspaceId }) => useDetectedPreviewLayout({ serverId: "host-a", workspaceId }),
    { initialProps: { workspaceId: "workspace-a" } },
  );
  fixture.projectId = "project-b";
  hook.rerender({ workspaceId: "workspace-b" });
  expect(hook.result.current.layout).toBeNull();
  await waitFor(() => expect(hook.result.current.layout).toBe("script"));
  await act(async () => resolveOld(bytes('{"dependencies":{"expo":"52"}}')));
  expect(hook.result.current.hasNative).toBe(false);
});
it("keeps native-client detection disabled and handles denied reads without launch", async () => {
  fixture.readFile.mockRejectedValue(new Error("FILE_ACCESS_DENIED"));
  const hook = renderHook(
    ({ enabled }) =>
      useDetectedPreviewLayout({ serverId: "host-a", workspaceId: "workspace-a", enabled }),
    { initialProps: { enabled: false } },
  );
  expect(fixture.readFile).not.toHaveBeenCalled();
  hook.rerender({ enabled: true });
  await waitFor(() => expect(hook.result.current.layout).toBe("script"));
});
it("shows Native for an Xcode project without a package manifest", async () => {
  fixture.scripts = [];
  fixture.readFile.mockRejectedValue(new Error("ENOENT"));
  fixture.listDirectory.mockResolvedValue({ entries: [{ name: "Probe.xcodeproj" }] });
  const hook = renderHook(() =>
    useDetectedPreviewLayout({ serverId: "host-a", workspaceId: "workspace-a" }),
  );
  await waitFor(() => expect(hook.result.current.layout).toBe("native"));
});
