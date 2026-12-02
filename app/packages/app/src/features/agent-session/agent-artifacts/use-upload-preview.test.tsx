/** @vitest-environment jsdom */
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DownloadableArtifact } from "./download";
import { clearUploadPreviewCacheForTests } from "./preview-cache";
import { useUploadPreview } from "./use-upload-preview";

const mocks = vi.hoisted(() => ({
  connected: true,
  route: undefined as { type: "directTcp" | "relay"; endpoint: string } | undefined,
  client: undefined as unknown as {
    getConnectionRoute: () => unknown;
    readFile: (cwd: string, path: string, requestId?: string, maxBytes?: number) => unknown;
  },
  hosts: [
    {
      serverId: "server",
      label: "Host",
      connections: [{ id: "direct:10.0.0.1:6767", type: "directTcp", endpoint: "10.0.0.1:6767" }],
      preferredConnectionId: "direct:10.0.0.1:6767",
    },
  ],
  requestToken: vi.fn(),
  loadSource: vi.fn(),
  saveBytes: vi.fn(),
  readFile: vi.fn(),
  releaseSource: vi.fn(),
}));

vi.mock("@/runtime/host-runtime", () => ({
  useHosts: () => mocks.hosts,
  useHostRuntimeIsConnected: () => mocks.connected,
}));

vi.mock("@/stores/session-store", () => ({
  useSessionStore: (selector: (state: unknown) => unknown) =>
    selector({
      sessions: {
        server: { client: mocks.client },
      },
    }),
}));

vi.mock("./download", () => ({
  requestArtifactDownloadToken: mocks.requestToken,
}));

vi.mock("./upload-preview-source", () => ({
  loadUploadPreviewSource: mocks.loadSource,
  saveUploadPreviewBytes: mocks.saveBytes,
  releaseUploadPreviewSource: mocks.releaseSource,
}));

const artifact: DownloadableArtifact = {
  kind: "generated",
  id: "generated:/repo/out/chart.png",
  cwd: "/repo",
  path: "out/chart.png",
  label: "chart.png",
  mimeType: "image/png",
  tier: "deliverable",
};

function renderPreview() {
  return renderHook(() => useUploadPreview({ serverId: "server", artifact, enabled: true }));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.connected = true;
  clearUploadPreviewCacheForTests();
  mocks.route = { type: "directTcp", endpoint: "192.168.1.5:6767" };
  mocks.client = { getConnectionRoute: () => mocks.route, readFile: mocks.readFile };
  mocks.hosts[0].connections = [
    { id: "direct:10.0.0.1:6767", type: "directTcp", endpoint: "10.0.0.1:6767" },
  ];
  mocks.requestToken.mockResolvedValue({
    token: "token",
    fileName: "chart.png",
    mimeType: "image/png",
    error: null,
  });
  mocks.loadSource.mockResolvedValue({ kind: "uri", uri: "file://cache/chart.png" });
  mocks.saveBytes.mockResolvedValue({ kind: "uri", uri: "file://rpc/chart.png" });
  mocks.readFile.mockResolvedValue({
    bytes: new Uint8Array([1, 2, 3]),
    mime: "image/png",
    path: "out/chart.png",
  });
});

afterEach(cleanup);

describe("useUploadPreview", () => {
  it.each(["docx", "pages", "epub", "zip", "numbers", "xlsb"])(
    "clears %s on transport loss with the same client and reauthorizes on reconnect",
    async (extension) => {
      const doc = {
        ...artifact,
        id: extension,
        path: `out/result.${extension}`,
        label: `result.${extension}`,
        mimeType: "application/octet-stream",
      };
      mocks.readFile.mockResolvedValue({ bytes: new Uint8Array([1, 2, 3]), size: 3 });
      const client = mocks.client;
      const { result, rerender } = renderHook(() =>
        useUploadPreview({ serverId: "server", artifact: doc, enabled: true }),
      );
      await waitFor(() => expect(result.current.status).toBe("ready"));
      mocks.connected = false;
      rerender();
      await waitFor(() => expect(result.current).toEqual({ status: "idle" }));
      expect(mocks.client).toBe(client);
      mocks.connected = true;
      rerender();
      await waitFor(() => expect(result.current.status).toBe("ready"));
      expect(mocks.requestToken).toHaveBeenCalledTimes(2);
      expect(mocks.readFile).toHaveBeenCalledTimes(2);
    },
  );
  it("does not reuse an in-flight document authorization after disconnect and reconnect", async () => {
    let complete!: (value: { bytes: Uint8Array; size: number }) => void;
    mocks.readFile.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          complete = resolve;
        }),
    );
    const doc = {
      ...artifact,
      id: "late",
      path: "out/letter.docx",
      label: "letter.docx",
      mimeType: "application/octet-stream",
    };
    const { result, rerender } = renderHook(() =>
      useUploadPreview({ serverId: "server", artifact: doc, enabled: true }),
    );
    await waitFor(() => expect(mocks.readFile).toHaveBeenCalledTimes(1));
    mocks.connected = false;
    rerender();
    await waitFor(() => expect(result.current).toEqual({ status: "idle" }));
    mocks.requestToken.mockResolvedValue({ error: "Access revoked" });
    mocks.connected = true;
    rerender();
    await waitFor(() =>
      expect(result.current).toEqual({ status: "error", message: "Access revoked" }),
    );
    complete({ bytes: new Uint8Array([1, 2, 3]), size: 3 });
    await waitFor(() =>
      expect(result.current).toEqual({ status: "error", message: "Access revoked" }),
    );
    expect(mocks.requestToken).toHaveBeenCalledTimes(2);
    expect(mocks.readFile).toHaveBeenCalledTimes(1);
  });
  it.each([
    [{ bytes: new Uint8Array([1]), size: 2 }, "PDF_BYTES_UNAVAILABLE"],
    [{ bytes: new Uint8Array(), size: 50 * 1024 * 1024 + 1 }, "File is too large to display"],
  ])("refuses incomplete or oversized PDF contents", async (file, message) => {
    mocks.readFile.mockResolvedValue(file);
    const pdf = {
      ...artifact,
      id: "pdf",
      label: "report.pdf",
      path: "out/report.pdf",
      mimeType: "application/pdf",
    };
    const { result } = renderHook(() =>
      useUploadPreview({ serverId: "server", artifact: pdf, enabled: true, cache: false }),
    );
    await waitFor(() => expect(result.current).toEqual({ status: "error", message }));
    expect(mocks.saveBytes).not.toHaveBeenCalled();
  });
  it("a new image tab reauthorizes even when its artifact sheet has a warm preview", async () => {
    const sheet = renderPreview();
    await waitFor(() => expect(sheet.result.current.status).toBe("ready"));
    sheet.unmount();
    mocks.requestToken.mockResolvedValue({ error: "Access revoked" });
    const tab = renderHook(() =>
      useUploadPreview({ serverId: "server", artifact, enabled: true, cache: false }),
    );
    await waitFor(() =>
      expect(tab.result.current).toEqual({ status: "error", message: "Access revoked" }),
    );
    expect(mocks.requestToken).toHaveBeenCalledTimes(2);
    expect(mocks.readFile).toHaveBeenCalledTimes(1);
  });
  it("an image tab releases its own preview when closed", async () => {
    const tab = renderHook(() =>
      useUploadPreview({ serverId: "server", artifact, enabled: true, cache: false }),
    );
    await waitFor(() => expect(tab.result.current.status).toBe("ready"));
    tab.unmount();
    expect(mocks.releaseSource).toHaveBeenCalledWith({ kind: "uri", uri: "file://rpc/chart.png" });
  });
  it.each(["xlsx", "pdf", "docx", "epub", "zip", "pages"])(
    "retains unchanged %s bytes while hidden, reauthorizes on return, and clears denial",
    async (extension) => {
      const spreadsheet = {
        ...artifact,
        id: "retained-sheet",
        path: `out/budget.${extension}`,
        label: `budget.${extension}`,
        mimeType: "application/octet-stream",
      };
      mocks.readFile.mockImplementation(async () => ({
        bytes: new Uint8Array([1, 2, 3]),
        size: 3,
      }));
      const { result, rerender } = renderHook(
        ({ enabled }) => useUploadPreview({ serverId: "server", artifact: spreadsheet, enabled }),
        { initialProps: { enabled: true } },
      );
      await waitFor(() => expect(result.current.status).toBe("ready"));
      const original = result.current;
      rerender({ enabled: false });
      expect(result.current).toBe(original);
      expect(mocks.requestToken).toHaveBeenCalledTimes(1);
      rerender({ enabled: true });
      await waitFor(() => expect(mocks.readFile).toHaveBeenCalledTimes(2));
      expect(result.current).toBe(original);
      rerender({ enabled: false });
      mocks.requestToken.mockResolvedValue({ error: "Permission denied" });
      rerender({ enabled: true });
      await waitFor(() =>
        expect(result.current).toEqual({ status: "error", message: "Permission denied" }),
      );
      expect(mocks.readFile).toHaveBeenCalledTimes(2);
      expect(mocks.requestToken).toHaveBeenCalledTimes(3);
    },
  );
  it("reads spreadsheet bytes over relay through the original token and read authority", async () => {
    mocks.route = { type: "relay", endpoint: "relay.example" };
    const bytes = new Uint8Array([1, 2, 3]);
    mocks.readFile.mockResolvedValue({ bytes, size: 3 });
    const spreadsheet = {
      ...artifact,
      id: "sheet",
      path: "out/budget.xlsx",
      label: "budget.xlsx",
      mimeType: "application/octet-stream",
    };
    const { result } = renderHook(() =>
      useUploadPreview({ serverId: "server", artifact: spreadsheet, enabled: true }),
    );
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current).toEqual({ status: "ready", source: { kind: "spreadsheet", bytes } });
    expect(mocks.requestToken).toHaveBeenCalledWith(mocks.client, spreadsheet);
    expect(mocks.readFile).toHaveBeenCalledWith(
      "/repo",
      "out/budget.xlsx",
      undefined,
      8 * 1024 * 1024,
    );
    expect(mocks.loadSource).not.toHaveBeenCalled();
    expect(mocks.saveBytes).not.toHaveBeenCalled();
  });
  it("reads images over a paired LAN session without treating its listener as a download server", async () => {
    const { result } = renderPreview();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current).toEqual({
      status: "ready",
      source: { kind: "uri", uri: "file://rpc/chart.png" },
    });
    expect(mocks.readFile).toHaveBeenCalledWith(
      "/repo",
      "out/chart.png",
      undefined,
      20 * 1024 * 1024,
    );
    expect(mocks.loadSource).not.toHaveBeenCalled();
  });

  it("retains direct HTTP downloads for streaming media", async () => {
    // Audio is read once through the bounded RPC preview; video stays a direct streaming download.
    const recording: DownloadableArtifact = {
      kind: "recording",
      id: "recording:video",
      label: "recording.mp4",
      path: "/uploads/recording.mp4",
      mimeType: "video/mp4",
    };
    const { result } = renderHook(() =>
      useUploadPreview({ serverId: "server", artifact: recording, enabled: true }),
    );
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(mocks.loadSource).toHaveBeenCalledWith(
      expect.objectContaining({ url: "http://192.168.1.5:6767/api/files/download?token=token" }),
    );
    expect(mocks.readFile).not.toHaveBeenCalled();
  });

  it("reads the bytes over the session connection on a relay-only route", async () => {
    mocks.route = { type: "relay", endpoint: "relay.example:443" };
    mocks.hosts[0].connections = [];
    const { result } = renderPreview();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current).toEqual({
      status: "ready",
      source: { kind: "uri", uri: "file://rpc/chart.png" },
    });
    expect(mocks.readFile).toHaveBeenCalledWith(
      "/repo",
      "out/chart.png",
      undefined,
      20 * 1024 * 1024,
    );
    expect(mocks.loadSource).not.toHaveBeenCalled();
    expect(mocks.requestToken).toHaveBeenCalledTimes(1);
  });

  it("does not use a saved direct address when the live route is relay", async () => {
    mocks.route = { type: "relay", endpoint: "relay.example:443" };
    const { result } = renderPreview();
    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(mocks.readFile).toHaveBeenCalledWith(
      "/repo",
      "out/chart.png",
      undefined,
      20 * 1024 * 1024,
    );
    expect(mocks.loadSource).not.toHaveBeenCalled();
  });

  it.each(["relay", "directTcp"] as const)(
    "previews a Working file through its workspace root on %s",
    async (type) => {
      mocks.route = { type, endpoint: "192.168.1.5:6767" };
      mocks.hosts[0].connections = [];
      const working: DownloadableArtifact = {
        ...artifact,
        kind: "working",
        id: "generated:/repo/out/notes.txt",
        path: "out/notes.txt",
        label: "notes.txt",
        mimeType: "text/plain",
        tier: "working",
      };
      mocks.saveBytes.mockResolvedValue({ kind: "text", text: "notes" });
      const { result } = renderHook(() =>
        useUploadPreview({ serverId: "server", artifact: working, enabled: true }),
      );
      await waitFor(() => expect(result.current.status).toBe("ready"));
      expect(mocks.readFile).toHaveBeenCalledWith(
        "/repo",
        "out/notes.txt",
        undefined,
        2 * 1024 * 1024,
      );
    },
  );

  it("explains that streaming media still needs a direct connection", async () => {
    mocks.route = { type: "relay", endpoint: "relay.example:443" };
    mocks.hosts[0].connections = [];
    const video: DownloadableArtifact = {
      kind: "recording",
      id: "recording:rec-1",
      label: "clip.mp4",
      path: "/home/user/.paseo/uploads/rec-1/clip.mp4",
      mimeType: "video/mp4",
    };
    const { result } = renderHook(() =>
      useUploadPreview({ serverId: "server", artifact: video, enabled: true }),
    );
    await waitFor(() => expect(result.current.status).toBe("error"));
    expect(result.current).toEqual({
      status: "error",
      message: "Connect directly to the host to preview this file.",
    });
    expect(mocks.readFile).not.toHaveBeenCalled();
    expect(mocks.requestToken).toHaveBeenCalledTimes(1);
  });

  it("shares one download between simultaneous and remounted previews", async () => {
    const first = renderPreview();
    const second = renderPreview();
    await waitFor(() => expect(first.result.current.status).toBe("ready"));
    await waitFor(() => expect(second.result.current.status).toBe("ready"));
    expect(mocks.readFile).toHaveBeenCalledTimes(1);
    first.unmount();
    const remounted = renderPreview();
    await waitFor(() => expect(remounted.result.current.status).toBe("ready"));
    expect(mocks.readFile).toHaveBeenCalledTimes(1);
    expect(mocks.loadSource).not.toHaveBeenCalled();
  });

  it.each(["directTcp", "relay"] as const)(
    "does not read bytes after a token denial on %s",
    async (type) => {
      mocks.route = { type, endpoint: "192.168.1.5:6767" };
      mocks.requestToken.mockResolvedValue({ token: null, error: "Permission denied" });
      const { result } = renderPreview();
      await waitFor(() =>
        expect(result.current).toEqual({ status: "error", message: "Permission denied" }),
      );
      expect(mocks.readFile).not.toHaveBeenCalled();
      expect(mocks.loadSource).not.toHaveBeenCalled();
    },
  );

  it("does not switch to HTTP when session read authorization is revoked", async () => {
    mocks.readFile.mockRejectedValue(new Error("Permission denied"));
    const { result } = renderPreview();
    await waitFor(() =>
      expect(result.current).toEqual({ status: "error", message: "Permission denied" }),
    );
    expect(mocks.loadSource).not.toHaveBeenCalled();
    expect(mocks.saveBytes).not.toHaveBeenCalled();
  });

  it("stays idle without requesting a token when previews are disabled", () => {
    const { result } = renderHook(() =>
      useUploadPreview({ serverId: "server", artifact, enabled: false }),
    );
    expect(result.current).toEqual({ status: "idle" });
    expect(mocks.requestToken).not.toHaveBeenCalled();
  });
});

it("bounded thumbnails own and release their bytes and never populate the shared preview cache", async () => {
  const thumbnail = renderHook(() =>
    useUploadPreview({ serverId: "server", artifact, enabled: true, maxBytesLimit: 1024 }),
  );
  await waitFor(() => expect(thumbnail.result.current.status).toBe("ready"));
  expect(mocks.readFile).toHaveBeenCalledWith("/repo", "out/chart.png", undefined, 1024);
  thumbnail.unmount();
  expect(mocks.releaseSource).toHaveBeenCalled();
  mocks.requestToken.mockResolvedValue({ error: "Access revoked" });
  const viewer = renderPreview();
  await waitFor(() =>
    expect(viewer.result.current).toEqual({ status: "error", message: "Access revoked" }),
  );
  expect(mocks.readFile).toHaveBeenCalledTimes(1);
});
