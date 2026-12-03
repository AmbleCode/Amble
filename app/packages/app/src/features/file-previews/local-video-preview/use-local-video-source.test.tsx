/** @vitest-environment jsdom */
import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import NativeAbortController from "abort-controller/dist/abort-controller";
import type { DaemonClient } from "@getpaseo/client/internal/daemon-client";
import { createHash } from "node:crypto";
import type { FileDownloadCommand, FileDownloadResult } from "@getpaseo/protocol/file-download";
import { useLocalVideoSource } from "./use-local-video-source";
import type { HostProfile } from "@/types/host-connection";

const close = vi.hoisted(() => vi.fn());
vi.mock("./stream-platform", () => ({
  exposeVideoStream: async () => ({ uri: "http://127.0.0.1/video", close }),
}));
vi.mock("@/stores/download-store", () => ({
  buildDownloadUrl: vi.fn(),
  resolveDaemonDownloadTarget: vi.fn(),
}));
beforeEach(() => vi.stubGlobal("AbortController", NativeAbortController));
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
function fixture() {
  const download = vi.fn(
    async (command: FileDownloadCommand): Promise<FileDownloadResult> =>
      command.action === "open"
        ? {
            status: "opened",
            transferId: "stream",
            mimeType: "video/mp4",
            fileName: "clip.mp4",
            size: 20,
          }
        : { status: "closed" },
  );
  const token = vi.fn(
    async (): Promise<{ token: string; error: null; mimeType?: string }> => ({
      token: "once",
      error: null,
    }),
  );
  let status: ((state: { status: string }) => void) | undefined;
  const client = {
    isConnected: true,
    getConnectionRoute: () => ({ type: "directTcp", endpoint: "192.168.1.8:6767" }),
    supportsFileMedia: () => true,
    fileDownload: download,
    requestDownloadToken: token,
    subscribeConnectionStatus: (listener: typeof status) => {
      status = listener;
      listener?.({ status: "connected" });
      return vi.fn();
    },
  } as unknown as DaemonClient;
  return { client, token, download, disconnect: () => status?.({ status: "disconnected" }) };
}
test("an encrypted LAN preview opens without an HTTP download and closes on hide", async () => {
  const f = fixture();
  const view = renderHook(
    ({ enabled }) =>
      useLocalVideoSource({
        client: f.client,
        daemonProfile: undefined,
        cwd: "/repo",
        path: "clip.mp4",
        enabled,
      }),
    { initialProps: { enabled: true } },
  );
  await waitFor(() => expect(view.result.current.status).toBe("ready"));
  expect(f.download).toHaveBeenCalledWith({ action: "open", token: "once", media: true });
  expect(f.download).toHaveBeenCalledTimes(1);
  view.rerender({ enabled: false });
  expect(close).toHaveBeenCalled();
  expect(f.download).toHaveBeenLastCalledWith({ action: "close", transferId: "stream" });
  view.unmount();
});
test("the host's loopback daemon plays videos even when the transport reports no route", async () => {
  const f = fixture();
  f.client.getConnectionRoute = () => undefined;
  const daemonProfile = hostProfile([
    { id: "local", type: "directTcp", endpoint: "localhost:6767" },
  ]);
  const view = renderHook(() =>
    useLocalVideoSource({
      client: f.client,
      daemonProfile,
      cwd: "/repo",
      path: "clip.mp4",
      enabled: true,
    }),
  );
  await waitFor(() => expect(view.result.current.status).toBe("ready"));
  expect(f.download).toHaveBeenCalledWith({ action: "open", token: "once", media: true });
  view.unmount();
});

test("a saved LAN address does not make a routeless connection host-local", () => {
  const f = fixture();
  f.client.getConnectionRoute = () => undefined;
  const daemonProfile = hostProfile([
    { id: "lan", type: "directTcp", endpoint: "192.168.1.8:6767" },
  ]);
  const view = renderHook(() =>
    useLocalVideoSource({
      client: f.client,
      daemonProfile,
      cwd: "/repo",
      path: "clip.mp4",
      enabled: true,
    }),
  );
  expect(view.result.current.status).toBe("blocked");
  expect(f.token).not.toHaveBeenCalled();
  view.unmount();
});

function hostProfile(connections: HostProfile["connections"]): HostProfile {
  return { connections } as unknown as HostProfile;
}

test("a disconnected device retires its paused stream", async () => {
  const f = fixture();
  const view = renderHook(() =>
    useLocalVideoSource({
      client: f.client,
      daemonProfile: undefined,
      cwd: "/repo",
      path: "clip.mp4",
      enabled: true,
    }),
  );
  await waitFor(() => expect(view.result.current.status).toBe("ready"));
  f.disconnect();
  await waitFor(() => expect(view.result.current.status).toBe("error"));
  expect(close).toHaveBeenCalled();
  view.unmount();
});
test("uploaded videos retain their upload token authority on LAN", async () => {
  const f = fixture();
  const uploadToken = vi.fn(async () => ({ token: "upload-once", error: null }));
  f.client.requestUploadDownloadToken = uploadToken as never;
  const view = renderHook(() =>
    useLocalVideoSource({
      client: f.client,
      daemonProfile: undefined,
      cwd: null,
      path: "clip.mp4",
      uploadPath: "/uploads/clip.mp4",
      enabled: true,
    }),
  );
  await waitFor(() => expect(view.result.current.status).toBe("ready"));
  expect(uploadToken).toHaveBeenCalledWith("/uploads/clip.mp4");
  expect(f.token).not.toHaveBeenCalled();
  expect(f.download).toHaveBeenCalledWith({ action: "open", token: "upload-once", media: true });
  view.unmount();
});
test("relay connections never request a video capability", async () => {
  const f = fixture();
  f.client.getConnectionRoute = () => ({ type: "relay", endpoint: "relay.example:443" });
  const view = renderHook(() =>
    useLocalVideoSource({
      client: f.client,
      daemonProfile: undefined,
      cwd: "/repo",
      path: "clip.mp4",
      enabled: true,
    }),
  );
  expect(view.result.current.status).toBe("blocked");
  expect(f.token).not.toHaveBeenCalled();
  view.unmount();
});

test("older encrypted LAN hosts play through verified downloads without guessed HTTP", async () => {
  const f = fixture();
  const bytes = Buffer.from("legacy video");
  f.client.supportsFileMedia = () => false;
  f.client.supportsFileDownloads = () => true;
  f.token.mockResolvedValue({ token: "once", error: null, mimeType: "video/mp4" });
  f.download.mockImplementation(async (command) => {
    if (command.action === "open")
      return { status: "opened", transferId: "legacy", fileName: "clip.mp4", size: bytes.length };
    if (command.action === "close") return { status: "closed" };
    return {
      status: "chunk",
      transferId: "legacy",
      offset: 0,
      data: bytes.toString("base64"),
      sha256: createHash("sha256").update(bytes).digest("hex"),
    };
  });
  const view = renderHook(() =>
    useLocalVideoSource({
      client: f.client,
      daemonProfile: undefined,
      cwd: "/repo",
      path: "clip.mp4",
      enabled: true,
    }),
  );
  await waitFor(() => expect(view.result.current.status).toBe("ready"));
  expect(f.download).toHaveBeenNthCalledWith(1, { action: "open", token: "once" });
  view.unmount();
  expect(close).toHaveBeenCalled();
});

test("a relay switch while authorizing cannot redeem the LAN video token", async () => {
  const f = fixture();
  let resolve!: (value: { token: string; error: null }) => void;
  f.token.mockImplementation(
    () =>
      new Promise((finish) => {
        resolve = finish;
      }),
  );
  const view = renderHook(() =>
    useLocalVideoSource({
      client: f.client,
      daemonProfile: undefined,
      cwd: "/repo",
      path: "clip.mp4",
      enabled: true,
    }),
  );
  f.client.getConnectionRoute = () => ({ type: "relay", endpoint: "192.168.1.8:6767" });
  resolve({ token: "once", error: null });
  await waitFor(() => expect(view.result.current.status).toBe("blocked"));
  expect(f.download).not.toHaveBeenCalled();
  view.unmount();
});
