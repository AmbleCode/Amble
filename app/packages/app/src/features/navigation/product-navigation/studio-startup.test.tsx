/** @vitest-environment jsdom */
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { PreviewClient } from "@/features/app-development/app-preview";
import { useStudioStartup } from "./studio-startup";
import type { WorkspaceAppPorts } from "./open-workspace-app";
const mocks = vi.hoisted(() => ({
  start: vi.fn(),
  open: vi.fn(),
  present: vi.fn(),
  presentWorkspace: vi.fn(),
}));
vi.mock("@/features/app-development/app-preview", () => ({ startProjectPreview: mocks.start }));
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  openRemotePreview: mocks.open,
  getClientPreviewBridge: () => ({ present: mocks.present }),
  presentWorkspacePreview: mocks.presentWorkspace,
}));
vi.mock("@/constants/platform", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/constants/platform")>()),
  isNative: true,
}));
const client = {} as PreviewClient;
const ports: WorkspaceAppPorts = {
  resume: async () => false,
  start: mocks.start,
  open: (target) => mocks.open(target, { expanded: true }),
  configure: () => {},
};
function useStartup(props: Parameters<typeof useStudioStartup>[0]) {
  return useStudioStartup(props, ports);
}
function input() {
  return {
    enabled: true,
    selectedServerId: "host-a",
    serverId: "host-a",
    workspaceId: "workspace-a",
    scriptName: "preview",
    client,
    connected: true,
    onError: vi.fn(),
    onPreviewTerminalAvailable: vi.fn(),
  };
}
function deferred() {
  let resolve!: (value: { scriptName: string }) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<{ scriptName: string }>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
beforeEach(() => {
  vi.clearAllMocks();
  mocks.open.mockResolvedValue(undefined);
});
afterEach(cleanup);
it("native App resumes the explicitly selected service through the exact viewer owner", async () => {
  mocks.present.mockResolvedValue(true);
  const view = renderHook(() => useStudioStartup({ ...input(), resumeScriptName: "preview" }));
  await act(async () => view.result.current.start());
  expect(mocks.present).toHaveBeenCalledExactlyOnceWith(
    { serverId: "host-a", workspaceId: "workspace-a", scriptName: "preview" },
    { expanded: true },
  );
  expect(mocks.presentWorkspace).not.toHaveBeenCalled();
  expect(mocks.start).not.toHaveBeenCalled();
  expect(mocks.open).not.toHaveBeenCalled();
});
it("native App opens a changed preview without resuming another retained service", async () => {
  mocks.present.mockResolvedValue(false);
  mocks.start.mockResolvedValue({ scriptName: "landing" });
  const view = renderHook(() =>
    useStudioStartup({ ...input(), scriptName: "landing", resumeScriptName: "landing" }),
  );
  await act(async () => view.result.current.start());
  expect(mocks.presentWorkspace).not.toHaveBeenCalled();
  expect(mocks.open).toHaveBeenCalledExactlyOnceWith(
    { serverId: "host-a", workspaceId: "workspace-a", scriptName: "landing" },
    { expanded: true, replaceExisting: true },
  );
});
it("does not open startup resolved after a host or workspace change", async () => {
  const request = deferred();
  mocks.start.mockReturnValue(request.promise);
  const original = input();
  const view = renderHook(useStartup, { initialProps: original });
  let completion!: Promise<void>;
  await act(async () => {
    completion = view.result.current.start();
  });
  const active = mocks.start.mock.calls[0][0].isActive;
  expect(active()).toBe(true);
  view.rerender({
    ...original,
    selectedServerId: "host-b",
    serverId: "host-b",
    workspaceId: "workspace-b",
  });
  expect(active()).toBe(false);
  mocks.start.mock.calls[0][0].onPreviewTerminalAvailable("stale-terminal");
  expect(original.onPreviewTerminalAvailable).not.toHaveBeenCalled();
  await act(async () => {
    request.resolve({ scriptName: "preview" });
    await completion;
  });
  expect(mocks.open).not.toHaveBeenCalled();
  expect(original.onError).not.toHaveBeenCalled();
});
it("cancels startup on unmount and suppresses its late error toast", async () => {
  const request = deferred();
  mocks.start.mockReturnValue(request.promise);
  const props = input();
  const view = renderHook(() => useStartup(props));
  let completion!: Promise<void>;
  await act(async () => {
    completion = view.result.current.start();
  });
  view.unmount();
  expect(mocks.start.mock.calls[0][0].isActive()).toBe(false);
  mocks.start.mock.calls[0][0].onPreviewTerminalAvailable("old-terminal");
  expect(props.onPreviewTerminalAvailable).not.toHaveBeenCalled();
  await act(async () => {
    request.reject(new Error("old failure"));
    await completion;
  });
  expect(mocks.open).not.toHaveBeenCalled();
  expect(props.onError).not.toHaveBeenCalled();
});
it("only the latest request opens the correct target", async () => {
  const first = deferred();
  const second = deferred();
  mocks.start.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const props = input();
  const view = renderHook(() => useStartup(props));
  let firstCompletion!: Promise<void>;
  let secondCompletion!: Promise<void>;
  await act(async () => {
    firstCompletion = view.result.current.start();
  });
  await act(async () => {
    secondCompletion = view.result.current.start();
  });
  expect(mocks.start.mock.calls[0][0].isActive()).toBe(false);
  mocks.start.mock.calls[0][0].onPreviewTerminalAvailable("old-terminal");
  mocks.start.mock.calls[1][0].onPreviewTerminalAvailable("frontend-terminal");
  expect(props.onPreviewTerminalAvailable).toHaveBeenCalledExactlyOnceWith("frontend-terminal");
  expect(mocks.open).not.toHaveBeenCalled();
  await act(async () => {
    second.resolve({ scriptName: "frontend" });
    await secondCompletion;
  });
  expect(mocks.open).toHaveBeenCalledExactlyOnceWith(
    { serverId: "host-a", workspaceId: "workspace-a", scriptName: "frontend" },
    { expanded: true },
  );
  await act(async () => {
    first.resolve({ scriptName: "old" });
    await firstCompletion;
  });
  expect(mocks.open).toHaveBeenCalledTimes(1);
});
it("cancels when leaving preview navigation and ignores old completion", async () => {
  const request = deferred();
  mocks.start.mockReturnValue(request.promise);
  const props = input();
  const view = renderHook(() => useStartup(props));
  let completion!: Promise<void>;
  await act(async () => {
    completion = view.result.current.start();
  });
  act(() => {
    view.result.current.cancel();
  });
  await act(async () => {
    request.resolve({ scriptName: "preview" });
    await completion;
  });
  expect(mocks.open).not.toHaveBeenCalled();
});
it("reports a current failure but never starts a target from a different selected host", async () => {
  const props = input();
  mocks.start.mockRejectedValue(new Error("secret service output: current failure"));
  const view = renderHook(useStartup, { initialProps: props });
  await act(async () => view.result.current.start());
  expect(props.onError).toHaveBeenCalledExactlyOnceWith({
    stage: "service-start",
    code: "PREVIEW_STARTUP_FAILED",
  });
  view.rerender({ ...props, selectedServerId: "host-b" });
  await act(async () => view.result.current.start());
  expect(mocks.start).toHaveBeenCalledTimes(1);
});
it("reports a fixed viewer transport code and the viewer-open stage", async () => {
  const props = input();
  mocks.start.mockResolvedValue({ scriptName: "preview" });
  mocks.open.mockRejectedValue(new Error("PREVIEW_CONNECTION_TIMEOUT"));
  const view = renderHook(useStartup, { initialProps: props });
  await act(async () => view.result.current.start());
  expect(props.onError).toHaveBeenCalledExactlyOnceWith({
    stage: "viewer-open",
    code: "PREVIEW_CONNECTION_TIMEOUT",
  });
});
it("keeps the host's remote viewing refusal as its own code at the viewer-open stage", async () => {
  const props = input();
  mocks.start.mockResolvedValue({ scriptName: "preview" });
  mocks.open.mockRejectedValue(new Error("PREVIEW_PAID_REQUIRED"));
  const view = renderHook(useStartup, { initialProps: props });
  await act(async () => view.result.current.start());
  expect(props.onError).toHaveBeenCalledExactlyOnceWith({
    stage: "viewer-open",
    code: "PREVIEW_PAID_REQUIRED",
  });
});
it("does not accept an arbitrary viewer error with a valid-looking code prefix", async () => {
  const props = input();
  mocks.start.mockResolvedValue({ scriptName: "preview" });
  mocks.open.mockRejectedValue(new Error("PREVIEW_ACCESS_DENIED: private host detail"));
  const view = renderHook(useStartup, { initialProps: props });
  await act(async () => view.result.current.start());
  expect(props.onError).toHaveBeenCalledExactlyOnceWith({
    stage: "viewer-open",
    code: "PREVIEW_STARTUP_FAILED",
  });
});
it("reports the resume stage without exposing a raw error", async () => {
  const props = input();
  const view = renderHook(() =>
    useStudioStartup(props, {
      ...ports,
      resume: async () => {
        throw new Error("private token");
      },
    }),
  );
  await act(async () => view.result.current.start());
  expect(props.onError).toHaveBeenCalledExactlyOnceWith({
    stage: "resume",
    code: "PREVIEW_STARTUP_FAILED",
  });
});
it("does not open a startup result delivered after unmount", async () => {
  const request = deferred();
  mocks.start.mockReturnValue(request.promise);
  const props = input();
  const view = renderHook(() => useStartup(props));
  let completion!: Promise<void>;
  await act(async () => {
    completion = view.result.current.start();
  });
  view.unmount();
  await act(async () => {
    request.resolve({ scriptName: "preview" });
    await completion;
  });
  expect(mocks.open).not.toHaveBeenCalled();
});
it("invalidates startup when switching workspace on the same host", async () => {
  const request = deferred();
  mocks.start.mockReturnValue(request.promise);
  const props = input();
  const view = renderHook(useStartup, { initialProps: props });
  let completion!: Promise<void>;
  await act(async () => {
    completion = view.result.current.start();
  });
  view.rerender({ ...props, workspaceId: "workspace-b" });
  await act(async () => {
    request.resolve({ scriptName: "preview" });
    await completion;
  });
  expect(mocks.open).not.toHaveBeenCalled();
});
it("suppresses a stale native-open rejection without closing another preview", async () => {
  mocks.start.mockResolvedValue({ scriptName: "preview" });
  const nativeOpen = deferred();
  mocks.open.mockReturnValue(nativeOpen.promise);
  const props = input();
  const view = renderHook(() => useStartup(props));
  let completion!: Promise<void>;
  await act(async () => {
    completion = view.result.current.start();
  });
  expect(mocks.open).toHaveBeenCalledOnce();
  act(() => view.result.current.cancel());
  await act(async () => {
    nativeOpen.reject(new Error("late native failure"));
    await completion;
  });
  expect(props.onError).not.toHaveBeenCalled();
});
