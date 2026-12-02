/** @vitest-environment jsdom */
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { useVideoThumbnail } from "./use-video-thumbnail";
import type { DownloadableArtifact } from "./download";

const fixture = vi.hoisted(() => ({
  connected: true,
  supported: true,
  request: vi.fn(),
  client: {},
}));
vi.mock("@/runtime/host-runtime", () => ({ useHostRuntimeIsConnected: () => fixture.connected }));
vi.mock("@/stores/session-store", () => ({
  useSessionStore: (select: (state: unknown) => unknown) =>
    select({
      sessions: {
        host: {
          client: fixture.client,
          serverInfo: { features: { videoThumbnails: fixture.supported } },
        },
      },
    }),
}));
vi.mock("./video-thumbnail-request", () => ({ requestVideoThumbnail: fixture.request }));
const artifact: DownloadableArtifact = {
  kind: "generated",
  cwd: "/repo",
  path: "clip.mp4",
  id: "clip",
  label: "clip.mp4",
  mimeType: "video/mp4",
  tier: "deliverable",
};
afterEach(() => {
  cleanup();
  fixture.connected = true;
  fixture.supported = true;
  fixture.client = {};
  fixture.request.mockReset();
});

test("older hosts retain the fallback without starting a request", () => {
  fixture.supported = false;
  const view = renderHook(() => useVideoThumbnail("host", artifact));
  expect(view.result.current).toMatchObject({ loading: false, uri: null });
  expect(fixture.request).not.toHaveBeenCalled();
});

test("selection changes abort old work and cannot paint a late poster", async () => {
  let release!: (value: string) => void;
  fixture.request
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          release = resolve;
        }),
    )
    .mockResolvedValueOnce("new-poster");
  const view = renderHook(({ item }) => useVideoThumbnail("host", item), {
    initialProps: { item: artifact },
  });
  const oldSignal = fixture.request.mock.calls[0][2] as AbortSignal;
  view.rerender({ item: { ...artifact, path: "other.mp4" } });
  await waitFor(() => expect(view.result.current.uri).toBe("new-poster"));
  expect(oldSignal.aborted).toBe(true);
  release("old-poster");
  await Promise.resolve();
  expect(view.result.current.uri).toBe("new-poster");
});

test("disconnect hides bytes immediately and reconnect waits for fresh authorization", async () => {
  fixture.request
    .mockResolvedValueOnce("poster")
    .mockImplementationOnce(() => new Promise(() => {}));
  const view = renderHook(() => useVideoThumbnail("host", artifact));
  await waitFor(() => expect(view.result.current.uri).toBe("poster"));
  fixture.connected = false;
  view.rerender();
  expect(view.result.current.uri).toBeNull();
  fixture.connected = true;
  view.rerender();
  expect(view.result.current).toMatchObject({ loading: true, uri: null });
});
