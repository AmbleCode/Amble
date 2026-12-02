/** @vitest-environment jsdom */
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import type { ToastApi } from "@/components/toast-host";
import { useLocalWebPreviewLinks } from "./index";

const mocks = vi.hoisted(() => ({ active: true, phoneBlocked: false, open: vi.fn() }));
vi.mock("@/hooks/use-is-local-daemon", () => ({ useIsLocalDaemon: () => false }));
vi.mock("@/components/retained-panel", () => ({ useRetainedPanelActive: () => mocks.active }));
vi.mock("@/features/mobile-viewer/client-preview", () => ({
  phonePreviewV1Unavailable: () => mocks.phoneBlocked,
  PHONE_PROJECT_PREVIEW_V1_MESSAGE: "Phone preview is unavailable.",
}));
vi.mock("../open-preview", () => ({ openStudioPreview: mocks.open }));

beforeEach(() => {
  mocks.active = true;
  mocks.phoneBlocked = false;
  mocks.open.mockReset();
});

function fixture() {
  const response = {
    workspaceId: "project",
    scripts: [{ scriptName: "docs", type: "service", port: 3000, lifecycle: "running" }],
  };
  const list = vi.fn(async () => response);
  const client = { isConnected: true, listWorkspaceScripts: list } as unknown as DaemonClient;
  const show = vi.fn();
  const input = {
    serverId: "mac",
    workspaceId: "project",
    client,
    isCompact: true,
    toast: { show } as unknown as ToastApi,
  };
  return { response, list, client, show, input };
}

it("claims local links, suppresses duplicate taps, and leaves public URLs to the caller", async () => {
  const f = fixture();
  const { result } = renderHook(() => useLocalWebPreviewLinks(f.input));
  act(() => {
    expect(result.current("https://example.com")).toBe(false);
    expect(result.current("http://localhost:3000/docs")).toBe(true);
    result.current("http://localhost:3000/docs");
  });
  await waitFor(() => expect(mocks.open).toHaveBeenCalledOnce());
  expect(f.list).toHaveBeenCalledOnce();
  expect(f.show).not.toHaveBeenCalled();
});

it("ignores pending work after host selection changes or the chat unmounts", async () => {
  const f = fixture();
  let resolve!: (result: typeof f.response) => void;
  f.list.mockImplementation(
    () =>
      new Promise((done) => {
        resolve = done;
      }),
  );
  const { result, rerender, unmount } = renderHook((input) => useLocalWebPreviewLinks(input), {
    initialProps: f.input,
  });
  act(() => {
    result.current("http://localhost:3000/docs");
  });
  rerender({ ...f.input, serverId: "other" });
  await act(async () => {
    resolve(f.response);
  });
  expect(mocks.open).not.toHaveBeenCalled();
  act(() => {
    result.current("http://localhost:3000/docs");
  });
  unmount();
  await act(async () => {
    resolve(f.response);
  });
  expect(mocks.open).not.toHaveBeenCalled();
  expect(f.show).not.toHaveBeenCalled();
});

it("keeps phone preview qualification ahead of host requests and reports the existing restriction", async () => {
  const f = fixture();
  mocks.phoneBlocked = true;
  const { result } = renderHook(() => useLocalWebPreviewLinks(f.input));
  act(() => {
    expect(result.current("http://localhost:3000/docs")).toBe(true);
  });
  await waitFor(() =>
    expect(f.show).toHaveBeenCalledWith(expect.stringContaining("PREVIEW_CLIENT_UNAVAILABLE"), {
      variant: "error",
    }),
  );
  expect(f.list).not.toHaveBeenCalled();
  expect(mocks.open).not.toHaveBeenCalled();
});

it("redacts unknown failures without claiming that the computer disconnected", async () => {
  const f = fixture();
  f.list.mockRejectedValue(new Error("secret host path and credential"));
  const { result } = renderHook(() => useLocalWebPreviewLinks(f.input));
  act(() => {
    result.current("http://localhost:3000/docs");
  });
  await waitFor(() => expect(f.show).toHaveBeenCalled());
  expect(f.show.mock.calls[0][0]).toContain("PREVIEW_CLIENT_FAILED");
  expect(f.show.mock.calls[0][0]).not.toContain("secret");
});
