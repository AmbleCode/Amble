// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import NativeAbortController from "abort-controller/dist/abort-controller";
import type {
  HostProfile,
  DirectTcpHostConnection,
  RelayHostConnection,
} from "@/types/host-connection";
import type { OwnerTransportRoute } from "@getpaseo/client/internal/owner-routing";
import type { DownloadClient } from "@/features/file-previews/file-downloads";
import { installPlatformDownloadSavePort } from "@/features/file-previews/file-downloads/platform-save";
import {
  useDownloadStore,
  MAX_SESSION_DOWNLOAD_BYTES,
  type Download,
  type DownloadedBytes,
} from "./download-store";
import { defaultHostAppearance } from "@/hosts/appearance";
import { i18n } from "@/i18n/i18next";

const fixture = vi.hoisted(() => ({
  files: new Set<string>(),
  deleted: vi.fn(),
  share: vi.fn(),
  available: vi.fn(),
  transfer: vi.fn(),
  createTransfer: vi.fn(),
  alert: vi.fn(),
  writes: [] as number[][],
  web: false,
}));
vi.mock("react-native", () => ({ Alert: { alert: fixture.alert } }));
vi.mock("expo-file-system", () => ({
  Paths: { cache: "cache://downloads" },
  File: class {
    uri: string;
    constructor(directory: string, name: string) {
      this.uri = `${directory}/${name}`;
    }
    get exists() {
      return fixture.files.has(this.uri);
    }
    open() {
      return {
        writeBytes(bytes: Uint8Array) {
          fixture.writes.push([...bytes]);
        },
        close() {},
      };
    }
    create() {
      fixture.files.add(this.uri);
    }
    write(bytes: Uint8Array) {
      fixture.writes.push([...bytes]);
    }
    delete() {
      fixture.files.delete(this.uri);
      fixture.deleted(this.uri);
    }
  },
}));
vi.mock("expo-file-system/legacy", () => ({
  createDownloadResumable: (...args: unknown[]) => {
    fixture.createTransfer(...args);
    return { downloadAsync: fixture.transfer };
  },
}));
vi.mock("expo-sharing", () => ({
  isAvailableAsync: fixture.available,
  shareAsync: fixture.share,
}));
vi.mock("@/constants/platform", () => ({
  get isWeb() {
    return fixture.web;
  },
}));
vi.mock("@/i18n/i18next", () => ({ i18n: { t: (key: string) => key } }));
vi.mock("@/utils/open-external-url", () => ({ openExternalUrl: vi.fn() }));

const profile = {
  serverId: "pc",
  connections: [{ id: "old", type: "directTcp", endpoint: "192.168.1.2:6767" }],
} as HostProfile;
const direct: OwnerTransportRoute = { type: "directTcp", endpoint: "192.168.1.40:6767" };
const tokenResponse = {
  token: "one-time",
  fileName: "video.mp4",
  mimeType: "video/mp4",
  error: null as string | null,
};
function nativeDownloadInput() {
  return {
    serverId: "pc",
    scopeId: "project",
    path: "output/video.mp4",
    fileName: "video.mp4",
    daemonProfile: profile,
    getConnectionRoute: vi.fn<() => OwnerTransportRoute | undefined>(() => direct),
    requestFileDownloadToken: vi.fn(async () => tokenResponse),
  };
}
function phoneDownloadClient() {
  return {
    supportsFileDownloads: () => true,
    fileDownload: vi.fn<DownloadClient["fileDownload"]>(async (command) => {
      if (command.action === "open")
        return { status: "opened", transferId: "phone", fileName: "video.mp4", size: 3 };
      if (command.action === "read")
        return {
          status: "chunk",
          transferId: "phone",
          offset: 0,
          data: "YWJj",
          sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
        };
      return { status: "closed" };
    }),
  };
}
function latest() {
  const state = useDownloadStore.getState();
  return state.downloads.get(state.activeDownloadId!);
}
beforeEach(() => {
  vi.clearAllMocks();
  fixture.files.clear();
  fixture.writes.length = 0;
  fixture.web = false;
  fixture.available.mockResolvedValue(true);
  fixture.share.mockResolvedValue(undefined);
  fixture.transfer.mockResolvedValue({ status: 200, uri: "cache://downloads/video.mp4" });
  useDownloadStore.setState({ downloads: new Map(), activeDownloadId: null });
});
afterEach(() => vi.unstubAllGlobals());

describe("file downloads to this device", () => {
  it("saves through the captured native owner on web without a browser handoff", async () => {
    fixture.web = true;
    const firstSink = {
      write: vi.fn(async () => {}),
      finish: vi.fn(async () => {}),
      abort: vi.fn(async () => {}),
    };
    const secondSink = {
      write: vi.fn(async () => {}),
      finish: vi.fn(async () => {}),
      abort: vi.fn(async () => {}),
    };
    const first = { prepare: vi.fn(async () => firstSink) };
    const second = { prepare: vi.fn(async () => secondSink) };
    let selected = first;
    const retire = installPlatformDownloadSavePort(() => selected);
    const request = { ...nativeDownloadInput(), downloadClient: phoneDownloadClient() };
    let authorize!: (value: typeof tokenResponse) => void;
    request.requestFileDownloadToken.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          authorize = resolve;
        }),
    );
    try {
      const result = useDownloadStore.getState().startDownload(request);
      await vi.waitFor(() => expect(request.requestFileDownloadToken).toHaveBeenCalledOnce());
      selected = second;
      authorize(tokenResponse);
      await result;
      expect(first.prepare).toHaveBeenCalledWith(3, "video.mp4");
      expect(firstSink.write).toHaveBeenCalledWith(Uint8Array.from([97, 98, 99]), 0);
      expect(firstSink.finish).toHaveBeenCalledWith(
        3,
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
      );
      expect(second.prepare).not.toHaveBeenCalled();
      expect(latest()?.status).toBe("complete");
      expect(latest()?.localFileId).toBeUndefined();
      expect(fixture.createTransfer).not.toHaveBeenCalled();
      expect(fixture.share).not.toHaveBeenCalled();
    } finally {
      retire();
    }
  });

  it("requires the scoped host transfer capability when a native save owner is installed", async () => {
    fixture.web = true;
    const prepare = vi.fn();
    const retire = installPlatformDownloadSavePort(() => ({ prepare }));
    const request = nativeDownloadInput();
    try {
      await useDownloadStore.getState().startDownload(request);
      expect(request.requestFileDownloadToken).not.toHaveBeenCalled();
      expect(prepare).not.toHaveBeenCalled();
      expect(fixture.createTransfer).not.toHaveBeenCalled();
      expect(latest()?.status).toBe("error");
    } finally {
      retire();
    }
  });
  it("uses the active PC address, reports progress, and shares a local video with its MIME type", async () => {
    fixture.transfer.mockImplementationOnce(async () => {
      fixture.createTransfer.mock.calls[0][3]({
        totalBytesWritten: 512,
        totalBytesExpectedToWrite: 1024,
      });
      expect(latest()?.progress).toMatchObject({
        percent: 0.5,
        bytesWritten: 512,
        totalBytes: 1024,
      });
      expect(fixture.share).not.toHaveBeenCalled();
      return { status: 200, uri: "cache://downloads/video.mp4" };
    });
    await useDownloadStore.getState().startDownload(nativeDownloadInput());
    expect(fixture.createTransfer.mock.calls[0][0]).toBe(
      "http://192.168.1.40:6767/api/files/download?token=one-time",
    );
    expect(fixture.share).toHaveBeenCalledWith("cache://downloads/video.mp4", {
      mimeType: "video/mp4",
      dialogTitle: "downloads.shareFileNamed",
    });
    expect(latest()?.status).toBe("complete");
  });

  it("fetches web downloads inside the app and saves the file it received", async () => {
    fixture.web = true;
    const link = { href: "", download: "", rel: "", click: vi.fn(), remove: vi.fn() };
    vi.stubGlobal("document", { createElement: () => link, body: { appendChild: vi.fn() } });
    const fetchFile = vi.fn(async () => new Response(new Uint8Array([1, 2, 3])));
    const downloadClient = phoneDownloadClient();
    await useDownloadStore
      .getState()
      .startDownload({ ...nativeDownloadInput(), downloadClient, fetchFile });
    expect(fetchFile).toHaveBeenCalledWith(
      "http://192.168.1.40:6767/api/files/download?token=one-time",
      { credentials: "include", redirect: "error" },
    );
    expect(link.href).toMatch(/^blob:/);
    expect(link.download).toBe("video.mp4");
    expect(link.click).toHaveBeenCalledTimes(1);
    expect(latest()?.status).toBe("complete");
    expect(fixture.share).not.toHaveBeenCalled();
    expect(fixture.transfer).not.toHaveBeenCalled();
    expect(downloadClient.fileDownload).not.toHaveBeenCalled();
  });

  it("retains legacy direct transports without route metadata", async () => {
    const request = nativeDownloadInput();
    request.getConnectionRoute.mockReturnValue(undefined);
    await useDownloadStore.getState().startDownload(request);
    expect(fixture.createTransfer.mock.calls[0][0]).toContain("http://192.168.1.2:6767/");
  });

  it("shows a popup without issuing a token or contacting a saved LAN address on relay", async () => {
    const request = nativeDownloadInput();
    request.getConnectionRoute.mockReturnValue({ type: "relay", endpoint: "relay.example" });
    await useDownloadStore.getState().startDownload(request);
    expect(request.requestFileDownloadToken).not.toHaveBeenCalled();
    expect(fixture.createTransfer).not.toHaveBeenCalled();
    expect(fixture.alert).toHaveBeenCalledWith(
      "downloads.relayUpdateTitle",
      "downloads.relayUpdateMessage",
    );
    expect(useDownloadStore.getState().downloads.size).toBe(0);
    expect(latest()).toBeUndefined();
  });

  it("shows the same warning in a browser only when Download is requested", async () => {
    fixture.web = true;
    const alert = vi.fn();
    vi.stubGlobal("alert", alert);
    const request = nativeDownloadInput();
    request.getConnectionRoute.mockReturnValue({ type: "relay", endpoint: "relay.example" });
    expect(alert).not.toHaveBeenCalled();
    await useDownloadStore.getState().startDownload(request);
    expect(alert).toHaveBeenCalledWith(
      "downloads.relayUpdateTitle\n\ndownloads.relayUpdateMessage",
    );
    expect(request.requestFileDownloadToken).not.toHaveBeenCalled();
    expect(fixture.createTransfer).not.toHaveBeenCalled();
    expect(fixture.alert).not.toHaveBeenCalled();
    expect(useDownloadStore.getState().downloads.size).toBe(0);
  });

  it("does not send a token after the connection changes during authorization", async () => {
    const request = nativeDownloadInput();
    request.getConnectionRoute
      .mockReturnValueOnce(direct)
      .mockReturnValue({ type: "relay", endpoint: "relay.example" });
    await useDownloadStore.getState().startDownload(request);
    expect(fixture.createTransfer).not.toHaveBeenCalled();
    expect(fixture.alert).toHaveBeenCalledWith(
      "downloads.relayUpdateTitle",
      "downloads.relayUpdateMessage",
    );
    expect(useDownloadStore.getState().downloads.size).toBe(0);
  });

  it("keeps a host authorization refusal and never attempts a transfer", async () => {
    const request = nativeDownloadInput();
    request.requestFileDownloadToken.mockResolvedValue({
      ...tokenResponse,
      error: "Access denied",
    });
    await useDownloadStore.getState().startDownload(request);
    expect(fixture.createTransfer).not.toHaveBeenCalled();
    expect(latest()).toMatchObject({ status: "error", message: "Access denied" });
  });

  it.each([401, 403, 404, 500])("never shares an HTTP %s error body as a video", async (status) => {
    fixture.transfer.mockResolvedValue({ status, uri: "cache://downloads/video.mp4" });
    await useDownloadStore.getState().startDownload(nativeDownloadInput());
    expect(fixture.share).not.toHaveBeenCalled();
    expect(fixture.deleted).toHaveBeenCalledWith("cache://downloads/video.mp4");
    expect(latest()?.status).toBe("error");
  });

  it("cleans a partial file after a failed transfer and allows retry", async () => {
    fixture.transfer.mockRejectedValueOnce(new Error("Connection lost"));
    await useDownloadStore.getState().startDownload(nativeDownloadInput());
    expect(fixture.files.size).toBe(0);
    await useDownloadStore.getState().startDownload(nativeDownloadInput());
    expect(latest()?.status).toBe("complete");
  });

  it("refuses an inaccessible download when this device has no save/share sheet", async () => {
    fixture.available.mockResolvedValue(false);
    const request = nativeDownloadInput();
    await useDownloadStore.getState().startDownload(request);
    expect(request.requestFileDownloadToken).not.toHaveBeenCalled();
    expect(latest()?.message).toBe("downloads.saveUnavailable");
  });

  it("coalesces repeated taps while authorization is pending", async () => {
    let authorize!: (value: typeof tokenResponse) => void;
    const request = nativeDownloadInput();
    request.requestFileDownloadToken.mockImplementation(
      () =>
        new Promise((resolve) => {
          authorize = resolve;
        }),
    );
    const first = useDownloadStore.getState().startDownload(request);
    await vi.waitFor(() => expect(request.requestFileDownloadToken).toHaveBeenCalledTimes(1));
    await useDownloadStore.getState().startDownload(request);
    expect(useDownloadStore.getState().downloads.size).toBe(1);
    authorize(tokenResponse);
    await first;
    expect(fixture.transfer).toHaveBeenCalledTimes(1);
  });

  it("reserves distinct cache files for simultaneous downloads with the same name", async () => {
    await Promise.all([
      useDownloadStore.getState().startDownload(nativeDownloadInput()),
      useDownloadStore
        .getState()
        .startDownload({ ...nativeDownloadInput(), path: "other/video.mp4" }),
    ]);
    expect(fixture.createTransfer.mock.calls.map((call) => call[1])).toEqual([
      "cache://downloads/video.mp4",
      "cache://downloads/video (1).mp4",
    ]);
  });
});

describe("completed phone downloads", () => {
  beforeEach(() => vi.stubGlobal("AbortController", NativeAbortController));

  it.each(["directTcp", "relay"] as const)(
    "reopens save/share for a completed %s transfer without downloading again",
    async (type) => {
      const request = {
        ...nativeDownloadInput(),
        downloadClient: phoneDownloadClient(),
        getConnectionRoute: () => ({ type, endpoint: "active.example:6767" }),
      };
      await useDownloadStore.getState().startDownload(request);
      const download = latest()!;
      expect(download).toMatchObject({
        status: "complete",
        nativeFile: { uri: "cache://downloads/video.mp4", mimeType: "video/mp4" },
      });
      expect(fixture.share).toHaveBeenCalledTimes(1);
      const commands = request.downloadClient.fileDownload.mock.calls.length;
      await useDownloadStore.getState().runFileAction(download.id, "share");
      expect(fixture.share).toHaveBeenCalledTimes(2);
      expect(fixture.share).toHaveBeenLastCalledWith("cache://downloads/video.mp4", {
        mimeType: "video/mp4",
        dialogTitle: "downloads.shareFileNamed",
      });
      expect(request.requestFileDownloadToken).toHaveBeenCalledTimes(1);
      expect(request.downloadClient.fileDownload).toHaveBeenCalledTimes(commands);
      expect(latest()?.fileAction).toBeUndefined();
      expect(fixture.createTransfer).not.toHaveBeenCalled();
    },
  );

  it.each(["http", "session"] as const)(
    "retains save/share after the older-host %s fallback",
    async (transport) => {
      const request = nativeDownloadInput();
      await useDownloadStore.getState().startDownload({
        ...request,
        ...(transport === "session"
          ? {
              activeConnectionId: "relay",
              readFile: vi.fn(async () => ({ bytes: Uint8Array.of(97, 98, 99), size: 3 })),
            }
          : {}),
      });
      expect(latest()?.status).toBe("complete");
      expect(fixture.share).toHaveBeenCalledTimes(1);
      await useDownloadStore.getState().runFileAction(latest()!.id, "share");
      expect(fixture.share).toHaveBeenCalledTimes(2);
      expect(request.requestFileDownloadToken).toHaveBeenCalledTimes(1);
    },
  );

  it("retains downloaded bytes when the sheet fails and retries with redacted recovery", async () => {
    fixture.share.mockRejectedValueOnce(new Error("file:///private/secret/report.xlsx"));
    const request = { ...nativeDownloadInput(), downloadClient: phoneDownloadClient() };
    await useDownloadStore.getState().startDownload(request);
    expect(latest()).toMatchObject({
      status: "complete",
      fileAction: { action: "share", status: "error", message: "downloads.shareFailed" },
    });
    expect(fixture.deleted).not.toHaveBeenCalled();
    expect(JSON.stringify(latest())).not.toContain("secret");
    await useDownloadStore.getState().runFileAction(latest()!.id, "share");
    expect(latest()?.fileAction).toBeUndefined();
    expect(fixture.share).toHaveBeenCalledTimes(2);
    expect(request.requestFileDownloadToken).toHaveBeenCalledOnce();
  });

  it("prevents duplicate sheets and ignores a dismissed sheet's late failure", async () => {
    let reject!: (error: Error) => void;
    fixture.share.mockImplementationOnce(() => new Promise<void>((_done, fail) => (reject = fail)));
    const first = useDownloadStore.getState().startDownload({
      ...nativeDownloadInput(),
      downloadClient: phoneDownloadClient(),
    });
    await vi.waitFor(() => expect(fixture.share).toHaveBeenCalledOnce());
    const id = latest()!.id;
    expect(latest()?.fileAction).toMatchObject({ action: "share", status: "pending" });
    await useDownloadStore.getState().runFileAction(id, "share");
    expect(fixture.share).toHaveBeenCalledOnce();
    useDownloadStore.getState().dismissDownload(id);
    const second = useDownloadStore.getState().startDownload(nativeDownloadInput());
    await vi.waitFor(() => expect(latest()?.status).toBe("complete"));
    expect(fixture.share).toHaveBeenCalledOnce();
    const next = latest();
    reject(new Error("private sheet failure"));
    await first;
    await second;
    expect(useDownloadStore.getState().downloads.has(id)).toBe(false);
    expect(latest()).toEqual({ ...next, fileAction: undefined });
  });

  it("skips a dismissed download waiting for another download's share sheet", async () => {
    let finish!: () => void;
    fixture.share.mockImplementationOnce(() => new Promise<void>((resolve) => (finish = resolve)));
    const first = useDownloadStore.getState().startDownload({
      ...nativeDownloadInput(),
      downloadClient: phoneDownloadClient(),
    });
    await vi.waitFor(() => expect(fixture.share).toHaveBeenCalledOnce());
    const second = useDownloadStore.getState().startDownload({
      ...nativeDownloadInput(),
      path: "other/video.mp4",
      downloadClient: phoneDownloadClient(),
    });
    await vi.waitFor(() => expect(latest()?.fileAction?.status).toBe("pending"));
    const dismissed = latest()!.id;
    expect(fixture.share).toHaveBeenCalledOnce();
    useDownloadStore.getState().dismissDownload(dismissed);
    finish();
    await Promise.all([first, second]);
    expect(fixture.share).toHaveBeenCalledOnce();
    expect(useDownloadStore.getState().downloads.has(dismissed)).toBe(false);
  });

  it("retains completion when sharing becomes unavailable and allows another try", async () => {
    await useDownloadStore.getState().startDownload(nativeDownloadInput());
    fixture.available.mockResolvedValueOnce(false);
    await useDownloadStore.getState().runFileAction(latest()!.id, "share");
    expect(latest()).toMatchObject({ status: "complete", fileAction: { status: "error" } });
    expect(fixture.share).toHaveBeenCalledOnce();
    await useDownloadStore.getState().runFileAction(latest()!.id, "share");
    expect(fixture.share).toHaveBeenCalledTimes(2);
  });

  it("never shares remote paths, incomplete files or a browser's native-looking record", async () => {
    const base: Download = {
      id: "phone",
      serverId: "pc",
      scopeId: "project",
      path: "C:/private/video.mp4",
      fileName: "video.mp4",
      status: "complete",
      startedAt: 1,
    };
    useDownloadStore.setState({ downloads: new Map([[base.id, base]]), activeDownloadId: base.id });
    await useDownloadStore.getState().runFileAction(base.id, "share");
    const native = {
      ...base,
      nativeFile: { uri: "cache://downloads/video.mp4", mimeType: "video/mp4" },
    };
    for (const status of ["downloading", "error", "handed-off", "cancelled"] as const) {
      useDownloadStore.setState({ downloads: new Map([[base.id, { ...native, status }]]) });
      await useDownloadStore.getState().runFileAction(base.id, "share");
    }
    fixture.web = true;
    useDownloadStore.setState({ downloads: new Map([[base.id, native]]) });
    await useDownloadStore.getState().runFileAction(base.id, "share");
    expect(fixture.share).not.toHaveBeenCalled();
  });
});

describe("installed desktop downloads", () => {
  function desktop(port: ReturnType<typeof vi.fn>) {
    fixture.web = true;
    vi.stubGlobal("window", { ambleDesktop: { fileDownloads: port } });
  }
  it("uses a native save with relay bytes and completes only after the save acknowledges", async () => {
    const port = vi.fn(async (command) => (command.action === "prepare" ? "save-id" : undefined));
    desktop(port);
    const fileDownload = vi.fn(async (command) => {
      if (command.action === "open")
        return { status: "opened", transferId: "transfer", fileName: "empty.zip", size: 0 };
      if (command.action === "read")
        return {
          status: "chunk",
          transferId: "transfer",
          offset: 0,
          data: "",
          sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
        };
      return { status: "closed" };
    });
    const request = {
      ...nativeDownloadInput(),
      downloadClient: { supportsFileDownloads: () => true, fileDownload },
      getConnectionRoute: () => ({ type: "relay" as const, endpoint: "relay.example" }),
    };
    port.mockImplementation(async (command) => {
      if (command.action === "prepare") return "save-id";
      if (command.action === "finish") {
        expect(latest()?.status).toBe("downloading");
        expect(latest()?.localFileId).toBeUndefined();
      }
    });
    await useDownloadStore.getState().startDownload(request);
    expect(latest()?.status).toBe("complete");
    expect(latest()?.localFileId).toBe("save-id");
    expect(port.mock.calls.some(([command]) => command.action === "legacy")).toBe(false);
    expect(fixture.createTransfer).not.toHaveBeenCalled();
    expect(fixture.alert).not.toHaveBeenCalled();
  });
  it("does not issue tokens when Save is cancelled", async () => {
    desktop(vi.fn(async () => null));
    const request = nativeDownloadInput();
    await useDownloadStore.getState().startDownload(request);
    expect(request.requestFileDownloadToken).not.toHaveBeenCalled();
    expect(latest()?.status).toBe("cancelled");
  });
  it("explains the host update required for relay without trying a saved LAN address", async () => {
    const port = vi.fn();
    desktop(port);
    const request = {
      ...nativeDownloadInput(),
      getConnectionRoute: () => ({ type: "relay" as const, endpoint: "relay.example" }),
    };
    await useDownloadStore.getState().startDownload(request);
    expect(latest()).toMatchObject({
      status: "error",
      message: expect.stringContaining("DOWNLOAD_HOST_UPDATE_REQUIRED"),
    });
    expect(request.requestFileDownloadToken).not.toHaveBeenCalled();
    expect(port).not.toHaveBeenCalled();
  });
  it("never falls back to an HTML link with an older installed preload", async () => {
    fixture.web = true;
    vi.stubGlobal("window", { paseoDesktop: {} });
    const request = nativeDownloadInput();
    await useDownloadStore.getState().startDownload(request);
    expect(latest()).toMatchObject({
      status: "error",
      message: expect.stringContaining("DOWNLOAD_CLIENT_UPDATE_REQUIRED"),
    });
    expect(request.requestFileDownloadToken).not.toHaveBeenCalled();
  });
  it("observes completion from the native direct fallback for older hosts", async () => {
    const port = vi.fn(async (command) => {
      if (command.action === "prepare") return "save-id";
      if (command.action === "status") return { status: "complete", bytes: 7, total: 7 };
    });
    desktop(port);
    await useDownloadStore.getState().startDownload(nativeDownloadInput());
    expect(latest()?.status).toBe("complete");
    expect(latest()?.localFileId).toBe("save-id");
    expect(port).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "legacy",
        url: "http://192.168.1.40:6767/api/files/download?token=one-time",
      }),
    );
  });
});

describe("desktop download failures name their real cause", () => {
  const bridge = (code: string) =>
    new Error(`Error invoking remote method 'lyre:file-download': Error: ${code}`);
  const causes: Array<[string, Error, string]> = [
    ["disk full", bridge("DOWNLOAD_DISK_FULL"), "DOWNLOAD_DISK_FULL"],
    ["destination denied", bridge("DOWNLOAD_DESTINATION_DENIED"), "DOWNLOAD_DESTINATION_DENIED"],
    ["destination busy", bridge("DOWNLOAD_DESTINATION_BUSY"), "DOWNLOAD_DESTINATION_BUSY"],
    ["invalid name", bridge("DOWNLOAD_DESTINATION_INVALID"), "DOWNLOAD_DESTINATION_INVALID"],
    ["missing folder", bridge("DOWNLOAD_DESTINATION_MISSING"), "DOWNLOAD_DESTINATION_MISSING"],
    ["integrity", bridge("DOWNLOAD_INTEGRITY_FAILED"), "DOWNLOAD_INTEGRITY_FAILED"],
    ["too many downloads", bridge("DOWNLOAD_LIMIT"), "DOWNLOAD_LIMIT"],
    ["unknown save error", bridge("DOWNLOAD_SAVE_FAILED"), "DOWNLOAD_SAVE_FAILED"],
    ["raw ENOSPC", new Error("ENOSPC: no space left on device, write"), "DOWNLOAD_DISK_FULL"],
    [
      "raw EPERM",
      new Error("EPERM: operation not permitted, rename"),
      "DOWNLOAD_DESTINATION_DENIED",
    ],
    ["connection reset", new Error("read ECONNRESET"), "DOWNLOAD_NETWORK"],
    ["session timeout", new Error("Timeout waiting for message (30000ms)"), "DOWNLOAD_TIMEOUT"],
  ];
  function emptyFileClient() {
    return {
      supportsFileDownloads: () => true,
      fileDownload: vi.fn(async (command: { action: string }) => {
        if (command.action === "open")
          return { status: "opened", transferId: "transfer", fileName: "empty.zip", size: 0 };
        if (command.action === "read")
          return {
            status: "chunk",
            transferId: "transfer",
            offset: 0,
            data: "",
            sha256: "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
          };
        return { status: "closed" };
      }),
    };
  }
  async function failFinish(failure: Error) {
    fixture.web = true;
    const port = vi.fn(async (command: { action: string }) => {
      if (command.action === "prepare") return "save-id";
      if (command.action === "finish") throw failure;
    });
    vi.stubGlobal("window", { ambleDesktop: { fileDownloads: port } });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await useDownloadStore.getState().startDownload({
      ...nativeDownloadInput(),
      downloadClient: emptyFileClient(),
      getConnectionRoute: () => ({ type: "relay" as const, endpoint: "relay.example" }),
    });
    const logged = warn.mock.calls.map((call) => call.join(" ")).join("\n");
    warn.mockRestore();
    return logged;
  }
  it.each(causes)("%s", async (_name, failure, code) => {
    const logged = await failFinish(failure);
    expect(latest()?.status).toBe("error");
    expect(latest()?.message).toContain(`(${code})`);
    expect(logged).toContain(`code=${code}`);
    expect(logged).not.toContain("one-time");
  });
  it("redacts home directories and signed URLs from the logged cause", async () => {
    const logged = await failFinish(
      new Error(
        "weird at C:\\Users\\user\\Downloads\\x.zip via http://192.168.1.2:6767/api/files/download?token=SECRETTOKEN",
      ),
    );
    expect(logged).toContain("code=DOWNLOAD_FAILED");
    expect(logged).not.toContain("Jon");
    expect(logged).not.toContain("SECRETTOKEN");
    expect(latest()?.message).toContain("(DOWNLOAD_FAILED)");
  });
  it("reports the cause the legacy desktop save recorded", async () => {
    fixture.web = true;
    const port = vi.fn(async (command: { action: string }) => {
      if (command.action === "prepare") return "save-id";
      if (command.action === "status")
        return {
          status: "error",
          bytes: 0,
          total: 0,
          code: "DOWNLOAD_TIMEOUT",
          detail: "no data for 30s",
        };
    });
    vi.stubGlobal("window", { ambleDesktop: { fileDownloads: port } });
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    await useDownloadStore.getState().startDownload(nativeDownloadInput());
    expect(latest()?.message).toContain("(DOWNLOAD_TIMEOUT)");
    expect(warn.mock.calls.join(" ")).toContain("no data for 30s");
    warn.mockRestore();
  });
});

describe("explicit receiving-desktop file actions", () => {
  function completed(id = "download-a", localFileId = "local-save-a"): Download {
    return {
      id,
      serverId: "remote-pc",
      scopeId: "project",
      path: "C:/remote/private/report.xlsx",
      fileName: "report.xlsx",
      status: "complete",
      startedAt: 1,
      localFileId,
    };
  }
  function actions(port = vi.fn(async (_input: unknown) => {})) {
    fixture.web = true;
    vi.stubGlobal("window", { ambleDesktop: { fileDownloadActions: port } });
    return port;
  }
  function seed(...downloads: Download[]) {
    useDownloadStore.setState({
      downloads: new Map(downloads.map((download) => [download.id, download])),
      activeDownloadId: downloads[0]?.id ?? null,
    });
  }

  it.each(["open", "reveal"] as const)(
    "%s uses only the local save ID and retains the notice",
    async (action) => {
      const port = actions();
      const download = completed();
      seed(download);
      await useDownloadStore.getState().runFileAction(download.id, action);
      expect(port).toHaveBeenCalledExactlyOnceWith({ action, id: "local-save-a" });
      expect(latest()).toMatchObject({ id: download.id, status: "complete" });
      expect(latest()?.fileAction).toBeUndefined();
    },
  );

  it("does nothing for remote paths, incomplete transfers, missing notices or an older bridge", async () => {
    const port = actions();
    const remote = { ...completed("remote"), localFileId: undefined };
    const pending = { ...completed("pending"), status: "downloading" as const };
    const failed = { ...completed("failed"), status: "error" as const };
    const handedOff = { ...completed("browser"), status: "handed-off" as const };
    seed(remote, pending, failed, handedOff);
    for (const id of ["remote", "pending", "failed", "browser", "missing"])
      await useDownloadStore.getState().runFileAction(id, "open");
    expect(port).not.toHaveBeenCalled();
    seed(completed());
    vi.stubGlobal("window", { ambleDesktop: {} });
    await useDownloadStore.getState().runFileAction("download-a", "open");
    expect(latest()?.fileAction).toBeUndefined();
    expect(port).not.toHaveBeenCalled();
  });

  it("does not dispatch desktop actions from native mobile", async () => {
    const port = actions();
    fixture.web = false;
    seed(completed());
    await useDownloadStore.getState().runFileAction("download-a", "open");
    expect(port).not.toHaveBeenCalled();
  });

  it("suppresses duplicate actions until the selected file action settles", async () => {
    let resolve!: () => void;
    const port = actions(vi.fn(() => new Promise<void>((done) => (resolve = done))));
    seed(completed());
    const first = useDownloadStore.getState().runFileAction("download-a", "open");
    expect(latest()?.fileAction).toMatchObject({ status: "pending", action: "open" });
    await useDownloadStore.getState().runFileAction("download-a", "reveal");
    expect(port).toHaveBeenCalledTimes(1);
    resolve();
    await first;
    port.mockResolvedValueOnce(undefined);
    await useDownloadStore.getState().runFileAction("download-a", "reveal");
    expect(port).toHaveBeenLastCalledWith({ action: "reveal", id: "local-save-a" });
  });

  it.each(["open", "reveal"] as const)(
    "redacts %s failures, keeps completion and allows retry",
    async (action) => {
      const port = actions(
        vi.fn(async () => {
          throw new Error("C:/private/person/token-secret.xlsx");
        }),
      );
      seed(completed());
      await useDownloadStore.getState().runFileAction("download-a", action);
      expect(latest()).toMatchObject({
        status: "complete",
        fileAction: { status: "error", action },
      });
      expect(latest()?.fileAction?.message).toBe(
        action === "open" ? "downloads.openFailed" : "downloads.revealFailed",
      );
      expect(JSON.stringify(latest())).not.toContain("token-secret");
      port.mockResolvedValueOnce(undefined);
      await useDownloadStore.getState().runFileAction("download-a", action);
      expect(latest()?.fileAction).toBeUndefined();
      expect(latest()?.status).toBe("complete");
    },
  );

  it("a dismissed download's rejection cannot affect the next notice or recreate the old one", async () => {
    let reject!: (error: Error) => void;
    actions(vi.fn(() => new Promise<void>((_done, fail) => (reject = fail))));
    const second = completed("download-b", "local-save-b");
    seed(completed(), second);
    const pending = useDownloadStore.getState().runFileAction("download-a", "open");
    useDownloadStore.getState().dismissDownload("download-a");
    reject(new Error("private local path"));
    await pending;
    expect(latest()).toEqual(second);
    expect(useDownloadStore.getState().downloads.has("download-a")).toBe(false);
  });

  it("settles only its own retained download after another becomes active", async () => {
    let reject!: () => void;
    actions(
      vi.fn(() => new Promise<void>((_done, fail) => (reject = () => fail(new Error("failed"))))),
    );
    const second = completed("download-b", "local-save-b");
    seed(completed(), second);
    const pending = useDownloadStore.getState().runFileAction("download-a", "reveal");
    useDownloadStore.setState({ activeDownloadId: second.id });
    reject();
    await pending;
    expect(latest()).toEqual(second);
    expect(useDownloadStore.getState().downloads.get("download-a")?.fileAction?.status).toBe(
      "error",
    );
  });

  it("releases a completed desktop save when its notice is dismissed", () => {
    const release = vi.fn(async (_input: unknown) => {});
    fixture.web = true;
    vi.stubGlobal("window", { ambleDesktop: { fileDownloads: release } });
    const second = completed("download-b", "local-save-b");
    seed(completed(), second);
    useDownloadStore.getState().dismissDownload("download-a");
    expect(release).toHaveBeenCalledExactlyOnceWith({ action: "release", id: "local-save-a" });
    useDownloadStore.getState().dismissAllCompleted();
    expect(release).toHaveBeenLastCalledWith({ action: "release", id: "local-save-b" });
  });
});

it.each<OwnerTransportRoute>([
  { type: "relay", endpoint: "relay.example" },
  { type: "directTcp", endpoint: "192.168.1.40:6792" },
])(
  "streams $type bytes into the phone cache before opening the existing OS share sheet",
  async (route) => {
    // Use the controller installed by React Native, without throwIfAborted.
    vi.stubGlobal("AbortController", NativeAbortController);
    // The secure account-LAN listener deliberately does not serve plain HTTP files.
    fixture.transfer.mockResolvedValue({ status: 404, uri: "cache://downloads/video.mp4" });
    const request = {
      ...nativeDownloadInput(),
      getConnectionRoute: () => route,
      downloadClient: phoneDownloadClient(),
    };
    await useDownloadStore.getState().startDownload(request);
    expect(fixture.writes).toEqual([[97, 98, 99]]);
    expect(fixture.share).toHaveBeenCalledWith("cache://downloads/video.mp4", {
      mimeType: "video/mp4",
      dialogTitle: "downloads.shareFileNamed",
    });
    expect(fixture.createTransfer).not.toHaveBeenCalled();
    expect(latest()?.status).toBe("complete");
  },
);

describe("phone downloads over secure local connections", () => {
  beforeEach(() => vi.stubGlobal("AbortController", NativeAbortController));
  function localInput() {
    return {
      ...nativeDownloadInput(),
      getConnectionRoute: () => ({ type: "directTcp" as const, endpoint: "192.168.1.40:6792" }),
      downloadClient: phoneDownloadClient(),
    };
  }

  it("preserves direct HTTP downloads when an older host has no transfer capability", async () => {
    const downloadClient = { ...phoneDownloadClient(), supportsFileDownloads: () => false };
    await useDownloadStore.getState().startDownload({ ...nativeDownloadInput(), downloadClient });
    expect(latest()?.status).toBe("complete");
    expect(fixture.createTransfer.mock.calls[0][0]).toBe(
      "http://192.168.1.40:6767/api/files/download?token=one-time",
    );
    expect(downloadClient.fileDownload).not.toHaveBeenCalled();
    expect(fixture.share).toHaveBeenCalledTimes(1);
  });

  it("checks native sharing before consuming a local download token", async () => {
    fixture.available.mockResolvedValue(false);
    const request = localInput();
    await useDownloadStore.getState().startDownload(request);
    expect(request.requestFileDownloadToken).not.toHaveBeenCalled();
    expect(request.downloadClient.fileDownload).not.toHaveBeenCalled();
    expect(fixture.createTransfer).not.toHaveBeenCalled();
    expect(latest()?.status).toBe("error");
  });

  it("never retries a host transfer denial over plain HTTP", async () => {
    const request = localInput();
    request.downloadClient.fileDownload.mockResolvedValue({
      status: "error",
      code: "DOWNLOAD_DENIED",
    });
    await useDownloadStore.getState().startDownload(request);
    expect(fixture.share).not.toHaveBeenCalled();
    expect(fixture.createTransfer).not.toHaveBeenCalled();
    expect(latest()).toMatchObject({
      status: "error",
      message: expect.stringContaining("DOWNLOAD_DENIED"),
    });
  });

  it("discards corrupt local bytes before offering them to the share sheet", async () => {
    const request = localInput();
    request.downloadClient.fileDownload
      .mockResolvedValueOnce({
        status: "opened",
        transferId: "phone",
        fileName: "video.mp4",
        size: 3,
      })
      .mockResolvedValueOnce({
        status: "chunk",
        transferId: "phone",
        offset: 0,
        data: "YWJj",
        sha256: "0".repeat(64),
      });
    await useDownloadStore.getState().startDownload(request);
    expect(fixture.writes).toEqual([[97, 98, 99]]);
    expect(fixture.share).not.toHaveBeenCalled();
    expect(fixture.files.size).toBe(0);
    expect(fixture.deleted).toHaveBeenCalledWith("cache://downloads/video.mp4");
    expect(latest()).toMatchObject({
      status: "error",
      message: expect.stringContaining("DOWNLOAD_INTEGRITY_FAILED"),
    });
  });

  it("cancels a stalled local transfer and removes its reserved cache file", async () => {
    const request = localInput();
    request.downloadClient.fileDownload.mockImplementation(async (command) => {
      if (command.action === "open")
        return { status: "opened", transferId: "phone", fileName: "video.mp4", size: 3 };
      if (command.action === "read") return new Promise(() => {});
      return { status: "closed" };
    });
    const pending = useDownloadStore.getState().startDownload(request);
    await vi.waitFor(() =>
      expect(request.downloadClient.fileDownload).toHaveBeenCalledWith({
        action: "read",
        transferId: "phone",
        offset: 0,
      }),
    );
    expect(latest()?.cancellable).toBe(true);
    useDownloadStore.getState().cancelDownload(latest()!.id);
    await pending;
    expect(latest()?.status).toBe("cancelled");
    expect(fixture.files.size).toBe(0);
    expect(fixture.share).not.toHaveBeenCalled();
    expect(fixture.createTransfer).not.toHaveBeenCalled();
    expect(request.downloadClient.fileDownload).toHaveBeenCalledWith({
      action: "close",
      transferId: "phone",
    });
  });
});

const FILE_BYTES = new TextEncoder().encode("relay download payload");
const FILE_PATH = "reports/données été.bin";
const FILE_NAME = "données été.bin";
const MIME_TYPE = "application/octet-stream";

const relayConnection: RelayHostConnection = {
  id: "relay:relay.paseo.sh:443",
  type: "relay",
  relayEndpoint: "relay.paseo.sh:443",
  daemonPublicKeyB64: "cHVibGljLWtleQ==",
};

// The #3753 shape: the relay hostname stored as a directTcp entry that nothing can reach.
const staleTcpConnection: DirectTcpHostConnection = {
  id: "direct:relay.paseo.sh:443",
  type: "directTcp",
  endpoint: "relay.paseo.sh:443",
};

const localTcpConnection: DirectTcpHostConnection = {
  id: "direct:localhost:6767",
  type: "directTcp",
  endpoint: "localhost:6767",
};

function profileWith(connections: HostProfile["connections"]): HostProfile {
  return {
    serverId: "srv_remote",
    label: "Remote",
    appearance: defaultHostAppearance(),
    lifecycle: {},
    connections,
    preferredConnectionId: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

function createTokenRequest(size: number | null = FILE_BYTES.byteLength) {
  const requested: string[] = [];
  return {
    requested,
    request: async (path: string) => {
      requested.push(path);
      return { token: "tok", fileName: FILE_NAME, mimeType: MIME_TYPE, size, error: null };
    },
  };
}

function createFileReader(read: () => Promise<{ bytes: Uint8Array; size: number }>) {
  const requested: string[] = [];
  return {
    requested,
    read: async (path: string) => {
      requested.push(path);
      return read();
    },
  };
}

function createFileSaver() {
  const savedFiles: DownloadedBytes[] = [];
  return {
    savedFiles,
    save: async (file: DownloadedBytes) => {
      savedFiles.push(file);
      return null;
    },
  };
}

function deferredSessionRead() {
  let finish!: (result: { bytes: Uint8Array; size: number }) => void;
  const promise = new Promise<{ bytes: Uint8Array; size: number }>((resolve) => {
    finish = resolve;
  });
  return {
    read: vi.fn(() => promise),
    finish: (result: { bytes: Uint8Array; size: number }) => finish(result),
  };
}

interface StartInput {
  profile: HostProfile;
  activeConnectionId: string | null;
  token?: ReturnType<typeof createTokenRequest>;
  reader?: ReturnType<typeof createFileReader>;
  saver?: ReturnType<typeof createFileSaver>;
  fetchFile?: typeof fetch;
}

async function startDownload(input: StartInput): Promise<Download | undefined> {
  const token = input.token ?? createTokenRequest();
  const reader =
    input.reader ??
    createFileReader(async () => ({ bytes: FILE_BYTES, size: FILE_BYTES.byteLength }));
  const saver = input.saver ?? createFileSaver();
  await useDownloadStore.getState().startDownload({
    serverId: "srv_remote",
    scopeId: "workspace-1",
    fileName: FILE_NAME,
    path: FILE_PATH,
    daemonProfile: input.profile,
    activeConnectionId: input.activeConnectionId,
    requestFileDownloadToken: token.request,
    readFile: reader.read,
    saveFile: saver.save,
    fetchFile: input.fetchFile ?? (async () => new Response(FILE_BYTES)),
  });
  const { activeDownloadId, downloads } = useDownloadStore.getState();
  return activeDownloadId ? downloads.get(activeDownloadId) : undefined;
}

describe("download store transport selection", () => {
  beforeEach(() => {
    vi.stubGlobal("AbortController", NativeAbortController);
    useDownloadStore.setState({ downloads: new Map(), activeDownloadId: null });
  });

  it("does not read or save a session file after token authorization is denied", async () => {
    const reader = createFileReader(async () => ({
      bytes: FILE_BYTES,
      size: FILE_BYTES.byteLength,
    }));
    const saver = createFileSaver();
    await useDownloadStore.getState().startDownload({
      serverId: "srv_remote",
      scopeId: "workspace-1",
      path: FILE_PATH,
      fileName: FILE_NAME,
      daemonProfile: profileWith([relayConnection]),
      activeConnectionId: relayConnection.id,
      requestFileDownloadToken: async () => ({
        token: null,
        fileName: null,
        mimeType: null,
        size: null,
        error: "DOWNLOAD_DENIED",
      }),
      readFile: reader.read,
      saveFile: saver.save,
    });
    expect(latest()).toMatchObject({
      status: "error",
      message: expect.stringContaining("DOWNLOAD_DENIED"),
    });
    expect(reader.requested).toEqual([]);
    expect(saver.savedFiles).toEqual([]);
  });

  it("does not save late session bytes after cancellation", async () => {
    const deferred = deferredSessionRead();
    const saver = createFileSaver();
    const pending = useDownloadStore.getState().startDownload({
      serverId: "srv_remote",
      scopeId: "workspace-1",
      path: FILE_PATH,
      fileName: FILE_NAME,
      daemonProfile: profileWith([relayConnection]),
      activeConnectionId: relayConnection.id,
      requestFileDownloadToken: createTokenRequest().request,
      readFile: deferred.read,
      saveFile: saver.save,
    });
    await vi.waitFor(() => expect(deferred.read).toHaveBeenCalledOnce());
    useDownloadStore.getState().cancelDownload(latest()!.id);
    deferred.finish({ bytes: FILE_BYTES, size: FILE_BYTES.byteLength });
    await pending;
    expect(latest()?.status).toBe("cancelled");
    expect(saver.savedFiles).toEqual([]);
  });

  it("downloads over the session when the active connection is the relay", async () => {
    const token = createTokenRequest();
    const reader = createFileReader(async () => ({
      bytes: FILE_BYTES,
      size: FILE_BYTES.byteLength,
    }));
    const saver = createFileSaver();

    const download = await startDownload({
      profile: profileWith([relayConnection]),
      activeConnectionId: relayConnection.id,
      token,
      reader,
      saver,
    });

    expect(download).toMatchObject({ fileName: FILE_NAME, status: "complete" });
    expect(token.requested).toEqual([FILE_PATH]);
    expect(reader.requested).toEqual([FILE_PATH]);
    expect(saver.savedFiles).toEqual([
      { bytes: FILE_BYTES, fileName: FILE_NAME, mimeType: MIME_TYPE },
    ]);
  });

  it("bounds the session read even when the token reports a smaller file", async () => {
    const readRequests: { path: string; maxBytes: number }[] = [];
    const saver = createFileSaver();
    await useDownloadStore.getState().startDownload({
      serverId: "srv_remote",
      scopeId: "workspace-1",
      fileName: FILE_NAME,
      path: FILE_PATH,
      daemonProfile: profileWith([relayConnection]),
      activeConnectionId: relayConnection.id,
      requestFileDownloadToken: createTokenRequest(1).request,
      readFile: async (path: string, maxBytes: number) => {
        readRequests.push({ path, maxBytes });
        return { bytes: FILE_BYTES, size: FILE_BYTES.byteLength };
      },
      saveFile: saver.save,
    });
    expect(readRequests).toEqual([{ path: FILE_PATH, maxBytes: MAX_SESSION_DOWNLOAD_BYTES }]);
    expect(saver.savedFiles).toEqual([
      { bytes: FILE_BYTES, fileName: FILE_NAME, mimeType: MIME_TYPE },
    ]);
  });

  it("ignores a directTcp entry that is not the active connection", async () => {
    const reader = createFileReader(async () => ({
      bytes: FILE_BYTES,
      size: FILE_BYTES.byteLength,
    }));
    const saver = createFileSaver();

    const download = await startDownload({
      profile: profileWith([staleTcpConnection, relayConnection]),
      activeConnectionId: relayConnection.id,
      reader,
      saver,
    });

    expect(download).toMatchObject({ status: "complete" });
    expect(reader.requested).toEqual([FILE_PATH]);
    expect(saver.savedFiles).toHaveLength(1);
  });

  it("keeps the HTTP token download when the active connection is directTcp", async () => {
    fixture.web = false;
    const reader = createFileReader(async () => ({
      bytes: FILE_BYTES,
      size: FILE_BYTES.byteLength,
    }));
    const saver = createFileSaver();

    const download = await startDownload({
      profile: profileWith([localTcpConnection, relayConnection]),
      activeConnectionId: localTcpConnection.id,
      reader,
      saver,
    });

    expect(download).toMatchObject({ status: "complete" });
    expect(reader.requested).toEqual([]);
    expect(saver.savedFiles).toEqual([]);
  });

  it("fails with the HTTP status when a proxy in front of the host rejects the download", async () => {
    fixture.web = true;
    const requests: Array<RequestInit | undefined> = [];
    const download = await startDownload({
      profile: profileWith([localTcpConnection]),
      activeConnectionId: localTcpConnection.id,
      fetchFile: async (_url, init) => {
        requests.push(init);
        return new Response("<h1>401 Authorization Required</h1>", {
          status: 401,
          headers: { "WWW-Authenticate": 'Basic realm="Paseo"' },
        });
      },
    });

    expect(download).toMatchObject({
      status: "error",
      message: i18n.t("downloads.httpFailed", { status: 401 }),
    });
    expect(requests).toEqual([{ credentials: "include", redirect: "error" }]);
  });

  it("reports a deleted upload as no longer available when its download token is refused", async () => {
    fixture.web = true;
    await useDownloadStore.getState().startDownload({
      serverId: "srv_remote",
      scopeId: "workspace-1",
      fileName: FILE_NAME,
      path: "/uploads/chat-artifacts/gone/video.mp4",
      daemonProfile: profileWith([localTcpConnection]),
      activeConnectionId: localTcpConnection.id,
      requestFileDownloadToken: async () => ({
        token: null,
        fileName: null,
        mimeType: null,
        size: null,
        error: "Upload not found",
      }),
    });
    expect(latest()).toMatchObject({
      status: "error",
      message: i18n.t("artifactsLibrary.unavailable"),
    });
  });

  it("fails with a readable message when the download request cannot reach the host", async () => {
    fixture.web = true;
    const download = await startDownload({
      profile: profileWith([localTcpConnection]),
      activeConnectionId: localTcpConnection.id,
      fetchFile: async () => {
        throw new TypeError("Failed to fetch");
      },
    });

    expect(download).toMatchObject({ status: "error", message: i18n.t("downloads.failed") });
  });

  it("fails with a readable message when the connection drops while the file is downloading", async () => {
    fixture.web = true;
    const saver = createFileSaver();
    const download = await startDownload({
      profile: profileWith([localTcpConnection]),
      activeConnectionId: localTcpConnection.id,
      fetchFile: async () =>
        new Response(
          new ReadableStream({
            start: (controller) => controller.error(new TypeError("network error")),
          }),
        ),
      saver,
    });

    expect(download).toMatchObject({ status: "error", message: i18n.t("downloads.failed") });
    expect(saver.savedFiles).toEqual([]);
  });

  it("fails the download and saves nothing when the session read fails", async () => {
    const reader = createFileReader(async () => {
      throw new Error("Connection lost");
    });
    const saver = createFileSaver();

    const download = await startDownload({
      profile: profileWith([relayConnection]),
      activeConnectionId: relayConnection.id,
      reader,
      saver,
    });

    expect(download).toMatchObject({
      status: "error",
      message: expect.stringContaining("DOWNLOAD_NETWORK"),
    });
    expect(saver.savedFiles).toEqual([]);
  });

  it("refuses a file over the session size limit before reading it", async () => {
    const token = createTokenRequest(MAX_SESSION_DOWNLOAD_BYTES + 1);
    const reader = createFileReader(async () => ({
      bytes: FILE_BYTES,
      size: FILE_BYTES.byteLength,
    }));
    const saver = createFileSaver();

    const download = await startDownload({
      profile: profileWith([relayConnection]),
      activeConnectionId: relayConnection.id,
      token,
      reader,
      saver,
    });

    expect(download).toMatchObject({
      status: "error",
      message: `${i18n.t("composer.errors.fileTooLarge", { fileName: FILE_NAME, size: "64 MB" })} (DOWNLOAD_SESSION_LIMIT)`,
    });
    expect(reader.requested).toEqual([]);
    expect(saver.savedFiles).toEqual([]);
  });

  it("fails instead of saving an empty file when the daemon returns no content", async () => {
    const reader = createFileReader(async () => ({ bytes: new Uint8Array(), size: 6 }));
    const saver = createFileSaver();

    const download = await startDownload({
      profile: profileWith([relayConnection]),
      activeConnectionId: relayConnection.id,
      reader,
      saver,
    });

    expect(download).toMatchObject({
      status: "error",
      message: expect.stringContaining("DOWNLOAD_INTEGRITY_FAILED"),
    });
    expect(saver.savedFiles).toEqual([]);
  });
});
