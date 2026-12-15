// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import { getElectronHost } from "@/desktop/electron/host";
import { shareNativeFile } from "@/features/file-previews/device-file-save";
import {
  transferDownload,
  prepareDesktopDownload,
  legacyDesktopDownload,
  classifyDownloadFailure,
  getPlatformDownloadSavePort,
  type PlatformDownloadSavePort,
  type DownloadClient,
  type DownloadSink,
} from "@/features/file-previews/file-downloads";
import { create, type StoreApi } from "zustand";
import { Alert } from "react-native";
import { File as FSFile, Paths } from "expo-file-system";
import * as LegacyFileSystem from "expo-file-system/legacy";
import * as Sharing from "expo-sharing";
import type { OwnerTransportRoute } from "@getpaseo/client/internal/owner-routing";
import type { HostProfile } from "@/types/host-connection";
import { buildDaemonWebSocketUrl } from "@/utils/daemon-endpoints";
import { isWeb } from "@/constants/platform";
import { i18n } from "@/i18n/i18next";

interface DownloadProgress {
  percent: number;
  bytesWritten: number;
  totalBytes: number;
  speed: number;
  eta: number;
}

// The session path holds the file in memory two to three times over (client chunks, the
// concatenated result, then the Blob or native write). Lift once the client streams chunks to disk.
export const MAX_SESSION_DOWNLOAD_BYTES = 64 * 1024 * 1024;

export interface DownloadedBytes {
  bytes: Uint8Array;
  fileName: string;
  mimeType: string | null;
}

export interface Download {
  id: string;
  serverId: string;
  scopeId: string;
  fileName: string;
  path: string;
  status: "downloading" | "complete" | "handed-off" | "error" | "cancelled";
  cancellable?: boolean;
  message?: string;
  progress?: DownloadProgress;
  startedAt: number;
  /** Opaque receiving-desktop save ID; never a path on the sending computer. */
  localFileId?: string;
  /** Completed bytes in this phone's cache, supplied only by the native save owner. */
  nativeFile?: { uri: string; mimeType: string | null };
  fileAction?: {
    action: "open" | "reveal" | "share";
    status: "pending" | "error";
    message?: string;
  };
}

interface DownloadState {
  downloads: Map<string, Download>;
  activeDownloadId: string | null;

  startDownload: (params: {
    serverId: string;
    scopeId: string;
    fileName: string;
    path: string;
    daemonProfile: HostProfile | undefined;
    downloadClient?: DownloadClient | null;
    getConnectionRoute?: () => OwnerTransportRoute | undefined;
    /** Connection the host runtime is using right now; `null` while disconnected. */
    activeConnectionId?: string | null;
    requestFileDownloadToken: (path: string) => Promise<{
      token: string | null;
      fileName: string | null;
      mimeType: string | null;
      size?: number | null;
      error: string | null;
    }>;
    /** Reads the whole file over the session socket; used when no direct HTTP endpoint is active. */
    readFile?: (path: string, maxBytes: number) => Promise<{ bytes: Uint8Array; size: number }>;
    saveFile?: typeof saveDownloadedBytes;
    fetchFile?: typeof fetch;
  }) => Promise<void>;

  cancelDownload: (id: string) => void;
  updateProgress: (id: string, progress: DownloadProgress) => void;
  completeDownload: (id: string, localFileId?: string) => void;
  runFileAction: (id: string, action: "open" | "reveal" | "share") => Promise<void>;
  failDownload: (id: string, message: string) => void;
  dismissDownload: (id: string) => void;
  dismissAllCompleted: () => void;
}

function generateDownloadId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

/**
 * A completed notice is the only thing that can reach a retained desktop save, so the
 * renderer tells the host when it drops one. Until then the save stays actionable.
 */
function releaseDesktopSave(localFileId: string | undefined): void {
  if (!localFileId || !isWeb) return;
  const port = getElectronHost()?.fileDownloads;
  if (typeof port !== "function") return;
  void port({ action: "release", id: localFileId }).catch(() => undefined);
}

const cancellations = new Map<string, AbortController>();

function resolveDownloadTransport(
  input: Pick<
    DownloadInput,
    "daemonProfile" | "activeConnectionId" | "downloadClient" | "readFile"
  > & {
    getConnectionRoute: () => OwnerTransportRoute | undefined;
    desktop: ReturnType<typeof getElectronHost>;
    platformSave: PlatformDownloadSavePort | undefined;
  },
) {
  const sessionOnly =
    input.activeConnectionId !== undefined &&
    input.daemonProfile?.connections.find(
      (connection) => connection.id === input.activeConnectionId,
    )?.type !== "directTcp";
  const hasSaveOwner = Boolean(input.desktop) || Boolean(input.platformSave);
  const needsConnection =
    hasSaveOwner || !isWeb || input.getConnectionRoute()?.type === "relay" || sessionOnly;
  const connectionTransfer =
    input.downloadClient?.supportsFileDownloads?.() === true && needsConnection;
  const sessionRead = sessionOnly && Boolean(input.readFile) && !hasSaveOwner;
  return {
    connectionTransfer,
    sessionRead,
    cancellable: Boolean(input.desktop) || connectionTransfer || sessionRead,
  };
}

async function prepareDownloadDestination(context: TransferContext): Promise<void> {
  const {
    platformSave,
    connectionTransfer,
    desktop,
    getConnectionRoute = () => undefined,
    resources,
    fileName,
    controller,
  } = context;
  if (platformSave && !connectionTransfer) throw new Error("DOWNLOAD_HOST_UPDATE_REQUIRED");
  if (!desktop) return;
  if (!desktop.fileDownloads) throw new Error("DOWNLOAD_CLIENT_UPDATE_REQUIRED");
  if (!connectionTransfer && getConnectionRoute()?.type === "relay")
    throw new Error("DOWNLOAD_HOST_UPDATE_REQUIRED");
  resources.desktopSave = await prepareDesktopDownload(desktop.fileDownloads, fileName);
  controller.signal.throwIfAborted();
}

export const useDownloadStore = create<DownloadState>()((set, get) => ({
  downloads: new Map(),
  activeDownloadId: null,

  startDownload: async ({
    serverId,
    scopeId,
    fileName,
    path,
    daemonProfile,
    downloadClient,
    getConnectionRoute = () => undefined,
    activeConnectionId,
    requestFileDownloadToken,
    readFile,
    saveFile = saveDownloadedBytes,
    fetchFile = fetch,
  }) => {
    const pending = [...get().downloads.values()].find(
      (item) =>
        item.serverId === serverId &&
        item.scopeId === scopeId &&
        item.path === path &&
        item.status === "downloading",
    );
    if (pending) {
      set({ activeDownloadId: pending.id });
      return;
    }
    const id = generateDownloadId();
    const desktop = isWeb ? getElectronHost() : null;
    const platformSave = getPlatformDownloadSavePort();
    const { connectionTransfer, sessionRead, cancellable } = resolveDownloadTransport({
      daemonProfile,
      activeConnectionId,
      downloadClient,
      getConnectionRoute,
      readFile,
      desktop,
      platformSave,
    });
    const controller = new AbortController();
    if (cancellable) cancellations.set(id, controller);
    const download: Download = {
      id,
      serverId,
      scopeId,
      fileName,
      path,
      status: "downloading",
      cancellable,
      startedAt: Date.now(),
    };

    set((state) => ({
      downloads: new Map(state.downloads).set(id, download),
      activeDownloadId: id,
    }));

    const resources: TransferResources = { transferred: false };
    const reportProgress = (bytes: number, total: number) => {
      const seconds = (Date.now() - download.startedAt) / 1000;
      const speed = seconds > 0 ? bytes / seconds : 0;
      get().updateProgress(id, {
        bytesWritten: bytes,
        totalBytes: total,
        percent: total ? bytes / total : 0,
        speed,
        eta: speed > 0 ? (total - bytes) / speed : 0,
      });
    };
    const context: TransferContext = {
      serverId,
      scopeId,
      fileName,
      path,
      daemonProfile,
      downloadClient,
      getConnectionRoute,
      activeConnectionId,
      requestFileDownloadToken,
      readFile,
      saveFile,
      fetchFile,
      resources,
      id,
      download,
      controller,
      desktop,
      platformSave,
      connectionTransfer,
      sessionRead,
      reportProgress,
      set,
      get,
    };
    try {
      await prepareDownloadDestination(context);
      if (connectionTransfer && downloadClient) await downloadThroughConnection(context);
      else if (sessionRead) await downloadThroughSessionRead(context);
      else await downloadThroughDirectEndpoint(context);
    } catch (error) {
      await handleDownloadError(context, error);
    } finally {
      cancellations.delete(id);
    }
  },

  cancelDownload: (id) => {
    cancellations.get(id)?.abort();
  },

  updateProgress: (id, progress) => {
    set((state) => {
      const download = state.downloads.get(id);
      if (!download || download.status !== "downloading") {
        return state;
      }
      const updated = new Map(state.downloads);
      updated.set(id, { ...download, progress });
      return { downloads: updated };
    });
  },

  completeDownload: (id, localFileId) => {
    set((state) => {
      const download = state.downloads.get(id);
      if (!download) {
        return state;
      }
      const updated = new Map(state.downloads);
      updated.set(id, { ...download, status: "complete", localFileId });
      return { downloads: updated };
    });
  },

  runFileAction: async (id, action) => {
    const download = get().downloads.get(id);
    const desktop = isWeb ? getElectronHost() : null;
    if (
      download?.status !== "complete" ||
      (action === "share"
        ? isWeb || !download.nativeFile
        : !download.localFileId || !desktop?.fileDownloadActions) ||
      download.fileAction?.status === "pending"
    )
      return;
    const fileAction = { action, status: "pending" as const };
    set((state) => ({
      downloads: new Map(state.downloads).set(id, { ...download, fileAction }),
    }));
    let message: string | undefined;
    try {
      if (action === "share") {
        await shareSavedFile(
          download.nativeFile!.uri,
          download.nativeFile!.mimeType,
          download.fileName,
          () => get().downloads.get(id)?.fileAction === fileAction,
        );
      } else {
        await desktop!.fileDownloadActions!({ action, id: download.localFileId! });
      }
    } catch {
      // Bridge errors can contain local paths or OS details; expose only fixed recovery copy.
      message = getFileActionError(action);
    }
    set((state) => {
      const current = state.downloads.get(id);
      if (
        current?.status !== "complete" ||
        current.localFileId !== download.localFileId ||
        current.nativeFile !== download.nativeFile ||
        current.fileAction !== fileAction
      )
        return state;
      return {
        downloads: new Map(state.downloads).set(id, {
          ...current,
          fileAction: message ? { action, status: "error", message } : undefined,
        }),
      };
    });
  },

  failDownload: (id, message) => {
    set((state) => {
      const download = state.downloads.get(id);
      if (!download) {
        return state;
      }
      const updated = new Map(state.downloads);
      updated.set(id, { ...download, status: "error", message });
      return { downloads: updated };
    });
  },

  dismissDownload: (id) => {
    releaseDesktopSave(get().downloads.get(id)?.localFileId);
    set((state) => {
      const updated = new Map(state.downloads);
      updated.delete(id);
      const newActiveId =
        state.activeDownloadId === id ? findMostRecentDownloadId(updated) : state.activeDownloadId;
      return { downloads: updated, activeDownloadId: newActiveId };
    });
  },

  dismissAllCompleted: () => {
    for (const download of get().downloads.values()) {
      if (download.status !== "downloading") releaseDesktopSave(download.localFileId);
    }
    set((state) => {
      const updated = new Map(state.downloads);
      for (const [id, download] of updated) {
        if (download.status !== "downloading") {
          updated.delete(id);
        }
      }
      let newActiveId: string | null;
      if (!state.activeDownloadId) newActiveId = null;
      else if (updated.has(state.activeDownloadId)) newActiveId = state.activeDownloadId;
      else newActiveId = findMostRecentDownloadId(updated);
      return { downloads: updated, activeDownloadId: newActiveId };
    });
  },
}));

function getFileActionError(action: "open" | "reveal" | "share"): string {
  if (action === "share")
    return i18n.t("downloads.shareFailed", {
      defaultValue:
        "The file could not be shared. Try again, or download it again. (DOWNLOAD_SHARE_FAILED)",
    });
  if (action === "open")
    return i18n.t("downloads.openFailed", {
      defaultValue:
        "The saved file could not be opened. Try again or show it in its folder. (DOWNLOAD_OPEN_FAILED)",
    });
  return i18n.t("downloads.revealFailed", {
    defaultValue: "The saved file could not be shown. Try again. (DOWNLOAD_REVEAL_FAILED)",
  });
}

interface TransferResources {
  targetFile?: FSFile;
  transferred: boolean;
  desktopSave?: Awaited<ReturnType<typeof prepareDesktopDownload>>;
}
type DownloadInput = Parameters<DownloadState["startDownload"]>[0];
interface TransferContext extends DownloadInput {
  getConnectionRoute: () => OwnerTransportRoute | undefined;
  resources: TransferResources;
  id: string;
  download: Download;
  controller: AbortController;
  fetchFile?: typeof fetch;
  desktop: ReturnType<typeof getElectronHost>;
  platformSave?: PlatformDownloadSavePort;
  connectionTransfer: boolean;
  sessionRead: boolean;
  reportProgress: (bytes: number, total: number) => void;
  set: StoreApi<DownloadState>["setState"];
  get: () => DownloadState;
}

async function completeNativeDownload(
  context: TransferContext,
  uri: string,
  fileName: string,
  mimeType: string | null,
): Promise<void> {
  context.set((state) => {
    const current = state.downloads.get(context.id);
    if (!current) return state;
    return {
      downloads: new Map(state.downloads).set(context.id, {
        ...current,
        status: "complete",
        fileName,
        nativeFile: { uri, mimeType },
      }),
    };
  });
  // The download is complete even if the OS sheet is cancelled or fails. Keep it retryable.
  await context.get().runFileAction(context.id, "share");
}

async function downloadThroughConnection(context: TransferContext): Promise<void> {
  const {
    connectionTransfer,
    downloadClient,
    requestFileDownloadToken,
    path,
    fileName,
    resources,
    controller,
    reportProgress,
    desktop,
    platformSave,
    set,
    get,
    id,
    download,
  } = context;
  if (connectionTransfer && downloadClient) {
    if (!isWeb && !(await Sharing.isAvailableAsync()))
      throw new Error(i18n.t("downloads.saveUnavailable"));
    const response = await requestFileDownloadToken(path);
    if (response.error || !response.token) throw new Error(response.error ?? "DOWNLOAD_DENIED");
    const resolvedName = response.fileName ?? fileName;
    let nativeHandle: ReturnType<FSFile["open"]> | undefined;
    try {
      await transferDownload({
        client: downloadClient,
        token: response.token,
        signal: controller.signal,
        progress: reportProgress,
        prepare: async (size): Promise<DownloadSink> => {
          if (resources.desktopSave) return resources.desktopSave.sink;
          if (platformSave) return platformSave.prepare(size, resolvedName);
          if (!isWeb) {
            resources.targetFile = resolveDownloadTargetFile(resolvedName);
            nativeHandle = resources.targetFile.open();
            return {
              async write(bytes) {
                nativeHandle!.writeBytes(bytes);
              },
              async finish() {
                nativeHandle!.close();
                nativeHandle = undefined;
              },
              async abort() {
                nativeHandle?.close();
                nativeHandle = undefined;
              },
            };
          }
          if (size > 16 * 1024 * 1024) throw new Error("DOWNLOAD_BROWSER_LIMIT");
          const chunks: Uint8Array<ArrayBuffer>[] = [];
          return {
            async write(bytes) {
              chunks.push(new Uint8Array(bytes));
            },
            async finish() {
              saveBrowserFile(
                new Blob(chunks, { type: response.mimeType ?? "application/octet-stream" }),
                resolvedName,
              );
              chunks.length = 0;
            },
            async abort() {
              chunks.length = 0;
            },
          };
        },
      });
      resources.transferred = true;
      if (!isWeb) {
        await completeNativeDownload(
          context,
          resources.targetFile!.uri,
          resolvedName,
          response.mimeType,
        );
        return;
      }
      if (isWeb && !desktop && !platformSave) {
        set((state) => ({
          downloads: new Map(state.downloads).set(id, {
            ...download,
            fileName: resolvedName,
            status: "handed-off",
          }),
        }));
      } else get().completeDownload(id, resources.desktopSave?.id);
      return;
    } finally {
      nativeHandle?.close();
    }
  }
}

async function downloadThroughDirectEndpoint(context: TransferContext): Promise<void> {
  const {
    requestFileDownloadToken,
    path,
    fileName,
    resources,
    controller,
    reportProgress,
    desktop,
    set: _set,
    get,
    id,
    download: _download,
  } = context;
  const downloadTarget = requireContextDownloadTarget(context);
  if (!isWeb && !(await Sharing.isAvailableAsync())) {
    throw new Error(i18n.t("downloads.saveUnavailable"));
  }
  const tokenResponse = await requestFileDownloadToken(path);
  if (tokenResponse.error || !tokenResponse.token) {
    throw new Error(tokenResponse.error ?? i18n.t("downloads.requestTokenFailed"));
  }

  const currentTarget = requireContextDownloadTarget(context);
  if (currentTarget.baseUrl !== downloadTarget.baseUrl) {
    throw new Error(i18n.t("downloads.connectionChanged"));
  }

  const resolvedFileName = tokenResponse.fileName ?? fileName;
  // The browser path fetches the file in the app (see fetchDownload), so the URL carries no
  // credentials; the desktop and native paths authenticate with the Authorization header.
  const downloadUrl = buildDownloadUrl(downloadTarget.baseUrl, tokenResponse.token, null);

  if (resources.desktopSave && desktop?.fileDownloads) {
    await legacyDesktopDownload({
      port: desktop.fileDownloads,
      id: resources.desktopSave.id,
      url: downloadUrl,
      authorization: downloadTarget.authHeader,
      signal: controller.signal,
      progress: reportProgress,
    });
    resources.transferred = true;
    get().completeDownload(id, resources.desktopSave.id);
    return;
  }

  if (isWeb) {
    // Fetch the file here rather than navigating the window to the host: a non-file response
    // (a proxy's 401 page, a 404) must fail the download, not replace the app.
    saveBrowserFile(await fetchDownload(context.fetchFile ?? fetch, downloadUrl), resolvedFileName);
    get().completeDownload(id);
    return;
  }

  const downloadStartTime = Date.now();
  resources.targetFile = resolveDownloadTargetFile(resolvedFileName);
  const downloadResumable = LegacyFileSystem.createDownloadResumable(
    downloadUrl,
    resources.targetFile.uri,
    downloadTarget.authHeader
      ? { headers: { Authorization: downloadTarget.authHeader } }
      : undefined,
    (data) => {
      const now = Date.now();
      const { totalBytesWritten, totalBytesExpectedToWrite } = data;

      if (totalBytesExpectedToWrite <= 0) {
        return;
      }

      const percent = totalBytesWritten / totalBytesExpectedToWrite;
      const elapsed = (now - downloadStartTime) / 1000;
      const speed = elapsed > 0 ? totalBytesWritten / elapsed : 0;
      const remaining = totalBytesExpectedToWrite - totalBytesWritten;
      const eta = speed > 0 ? remaining / speed : 0;

      get().updateProgress(id, {
        percent,
        bytesWritten: totalBytesWritten,
        totalBytes: totalBytesExpectedToWrite,
        speed,
        eta,
      });
    },
  );

  const result = await downloadResumable.downloadAsync();
  if (!result) {
    throw new Error(i18n.t("downloads.cancelled"));
  }
  if (result.status !== 200) {
    throw new Error(i18n.t("downloads.httpFailed", { status: result.status }));
  }
  resources.transferred = true;
  await completeNativeDownload(context, result.uri, resolvedFileName, tokenResponse.mimeType);
}

/** Older non-HTTP peers use the already-authorized workspace session, with bounded memory. */
async function downloadThroughSessionRead(context: TransferContext): Promise<void> {
  const { requestFileDownloadToken, readFile, saveFile, path, fileName, controller } = context;
  if (!readFile || !saveFile) throw new Error("DOWNLOAD_HOST_UPDATE_REQUIRED");
  if (!isWeb && !(await Sharing.isAvailableAsync()))
    throw new Error(i18n.t("downloads.saveUnavailable"));
  const response = await requestFileDownloadToken(path);
  if (controller.signal.aborted) throw new Error("DOWNLOAD_CANCELLED");
  if (response.error || !response.token)
    throw new Error(response.error ?? i18n.t("downloads.requestTokenFailed"));
  const resolvedName = response.fileName ?? fileName;
  if (typeof response.size === "number" && response.size > MAX_SESSION_DOWNLOAD_BYTES)
    throw new Error("DOWNLOAD_SESSION_LIMIT");
  const { bytes, size } = await readFile(path, MAX_SESSION_DOWNLOAD_BYTES);
  if (controller.signal.aborted) throw new Error("DOWNLOAD_CANCELLED");
  if (bytes.byteLength !== size) throw new Error("DOWNLOAD_INTEGRITY_FAILED");
  if (size > MAX_SESSION_DOWNLOAD_BYTES) throw new Error("DOWNLOAD_SESSION_LIMIT");
  const savedUri = await saveFile({ bytes, fileName: resolvedName, mimeType: response.mimeType });
  if (controller.signal.aborted) throw new Error("DOWNLOAD_CANCELLED");
  context.resources.transferred = true;
  await completeSessionDownload(context, savedUri, resolvedName, response.mimeType);
}

async function completeSessionDownload(
  context: TransferContext,
  savedUri: string | null,
  resolvedName: string,
  mimeType: string | null,
): Promise<void> {
  const { saveFile, get, id } = context;
  if (savedUri !== null && !isWeb) {
    await completeNativeDownload(context, savedUri, resolvedName, mimeType);
    return;
  }
  if (savedUri === null && saveFile === saveDownloadedBytes && isWeb) {
    context.set((state) => ({
      downloads: new Map(state.downloads).set(id, {
        ...context.download,
        fileName: resolvedName,
        status: "handed-off",
      }),
    }));
  } else get().completeDownload(id);
}

function requireContextDownloadTarget(
  context: TransferContext,
): DownloadTarget & { baseUrl: string } {
  const { activeConnectionId, daemonProfile } = context;
  const connection = daemonProfile?.connections.find((entry) => entry.id === activeConnectionId);
  // No active connection means disconnected, which the request itself reports.
  if (activeConnectionId && connection?.type !== "directTcp")
    throw new RelayDownloadUnavailableError(i18n.t("downloads.directRequired"));
  return requireDownloadTarget(
    daemonProfile,
    context.getConnectionRoute() ??
      (connection?.type === "directTcp"
        ? { type: "directTcp", endpoint: connection.endpoint }
        : undefined),
  );
}

async function handleDownloadError(context: TransferContext, error: unknown): Promise<void> {
  const {
    resources,
    controller,
    download,
    id,
    set,
    get,
    desktop,
    connectionTransfer,
    sessionRead,
  } = context;
  if (!resources.transferred) await resources.desktopSave?.sink.abort().catch(() => undefined);
  if (
    controller.signal.aborted ||
    (error instanceof Error && error.message === "DOWNLOAD_CANCELLED")
  ) {
    cleanupFailedTransfer(resources.targetFile, resources.transferred);
    set((state) => ({
      downloads: new Map(state.downloads).set(id, { ...download, status: "cancelled" }),
    }));
    return;
  }
  cleanupFailedTransfer(resources.targetFile, resources.transferred);
  if (error instanceof RelayDownloadUnavailableError) {
    get().dismissDownload(id);
    showRelayDownloadWarning();
    return;
  }
  const rawMessage = error instanceof Error ? error.message : "";
  if (/upload not found|no longer available|file could not be found|http 404/i.test(rawMessage)) {
    get().failDownload(id, i18n.t("artifactsLibrary.unavailable"));
    return;
  }
  const { code, detail } = classifyDownloadFailure(error);
  const recovery: Record<string, string> = {
    DOWNLOAD_SESSION_LIMIT: i18n.t("composer.errors.fileTooLarge", {
      fileName: download.fileName,
      size: "64 MB",
    }),
    DOWNLOAD_HOST_UPDATE_REQUIRED:
      "Update Amble on the sending computer to download over this connection. Older hosts support direct downloads only.",
    DOWNLOAD_CLIENT_UPDATE_REQUIRED: "Update this desktop app to save downloads.",
    DOWNLOAD_BROWSER_LIMIT:
      "This browser can save relay downloads up to 16 MiB. Use the desktop app for this file.",
    DOWNLOAD_DENIED:
      "File access ended or the download expired. Check your connection and access, then try again.",
    DOWNLOAD_CHANGED: "The file changed during download. Try again after it finishes saving.",
    DOWNLOAD_INTEGRITY_FAILED:
      "The received file was incomplete or did not match. Try the download again.",
    DOWNLOAD_HTTP_FAILED:
      "The sending computer could not complete the download. Check the direct connection or update that computer for relay downloads.",
    DOWNLOAD_DISK_FULL:
      "There is not enough free space to save this file. Free up space on that drive or choose another location, then try again.",
    DOWNLOAD_DESTINATION_DENIED:
      "Amble isn't allowed to write to that location. Choose another folder, or check antivirus and Controlled Folder Access, then try again.",
    DOWNLOAD_DESTINATION_BUSY:
      "The destination file is in use by another program. Close it or choose another name, then try again.",
    DOWNLOAD_DESTINATION_INVALID:
      "That file name or folder can't be used on this computer. Choose a shorter name or a different folder.",
    DOWNLOAD_DESTINATION_MISSING:
      "The folder you chose no longer exists. Choose another folder and try again.",
    DOWNLOAD_NETWORK:
      "The connection to the sending computer dropped. Check your connection and try again.",
    DOWNLOAD_TIMEOUT:
      "The sending computer stopped responding. Check your connection and try again.",
    DOWNLOAD_HOST_ERROR:
      "The sending computer could not read the file. Check that it still exists and is not in use there, then try again.",
    DOWNLOAD_FILE_MISSING: "The file no longer exists on the sending computer.",
    DOWNLOAD_LIMIT: "Too many downloads are running. Wait for one to finish, then try again.",
    DOWNLOAD_SAVE_FAILED:
      "The file could not be written to the chosen location. Check available disk space and permissions, then try again.",
  };
  const known = Boolean(recovery[code]);
  let message = error instanceof Error ? error.message : code;
  if (known) message = `${recovery[code]} (${code})`;
  else if (desktop || connectionTransfer || sessionRead)
    message =
      "The file could not be saved. Check your connection, available disk space and destination, then try again. (DOWNLOAD_FAILED)";
  let transportKind = "direct";
  if (connectionTransfer) transportKind = "connection";
  else if (sessionRead) transportKind = "session";
  // The underlying cause is logged on every platform; the file name is the only identifier kept.
  console.warn(
    `[DownloadStore] Download failed: code=${code} file=${JSON.stringify(download.fileName)} ` +
      `transport=${desktop ? "desktop" : "web-or-native"}/${transportKind} detail=${detail}`,
  );
  get().failDownload(id, message);
}

function cleanupFailedTransfer(targetFile: FSFile | undefined, transferred: boolean): void {
  if (!targetFile || transferred) return;
  // Only the uniquely reserved cache file belongs to this failed transfer.
  try {
    targetFile.delete();
  } catch {
    // Cleanup must not hide the transfer error.
  }
}

function findMostRecentDownloadId(downloads: Map<string, Download>): string | null {
  let mostRecent: Download | null = null;
  for (const download of downloads.values()) {
    if (!mostRecent || download.startedAt > mostRecent.startedAt) {
      mostRecent = download;
    }
  }
  return mostRecent?.id ?? null;
}

export interface DownloadTarget {
  baseUrl: string | null;
  authHeader: string | null;
  authCredentials: { username: string; password: string } | null;
}

class RelayDownloadUnavailableError extends Error {}

function requireDownloadTarget(
  daemon: HostProfile | undefined,
  route: OwnerTransportRoute | undefined,
): DownloadTarget & { baseUrl: string } {
  if (route?.type === "relay") {
    throw new RelayDownloadUnavailableError(i18n.t("downloads.directRequired"));
  }
  const target = resolveActiveDownloadTarget(daemon, route);
  if (!target.baseUrl) throw new Error(i18n.t("downloads.directRequired"));
  return { ...target, baseUrl: target.baseUrl };
}

function showRelayDownloadWarning(): void {
  const title = i18n.t("downloads.relayUpdateTitle", {
    defaultValue: "Update the sending computer for relay downloads",
  });
  const message = i18n.t("downloads.relayUpdateMessage", {
    defaultValue:
      "Update Amble on the sending computer to download over this connection. Older hosts support direct downloads only. (DOWNLOAD_HOST_UPDATE_REQUIRED)",
  });
  if (isWeb) {
    globalThis.alert(`${title}\n\n${message}`);
  } else {
    Alert.alert(title, message);
  }
}

/** An active relay must never send a file token to a stale saved LAN address. */
export function resolveActiveDownloadTarget(
  daemon: HostProfile | undefined,
  route: OwnerTransportRoute | undefined,
): DownloadTarget {
  if (route?.type === "relay") {
    return { baseUrl: null, authHeader: null, authCredentials: null };
  }
  // Legacy direct and local IPC transports do not advertise a route.
  return resolveDaemonDownloadTarget(daemon, route?.endpoint);
}

export function resolveDaemonDownloadTarget(
  daemon?: HostProfile,
  activeEndpoint?: string,
): DownloadTarget {
  const savedConnection =
    daemon?.connections
      .filter((conn) => conn.type === "directTcp")
      .find((conn) => !activeEndpoint || conn.endpoint === activeEndpoint) ?? null;
  const endpoint = activeEndpoint ?? savedConnection?.endpoint;
  if (!endpoint) {
    return { baseUrl: null, authHeader: null, authCredentials: null };
  }

  let parsed: URL;
  try {
    parsed = new URL(
      buildDaemonWebSocketUrl(endpoint, { useTls: savedConnection?.useTls ?? false }),
    );
  } catch {
    return { baseUrl: null, authHeader: null, authCredentials: null };
  }

  if (parsed.protocol === "ws:") {
    parsed.protocol = "http:";
  } else if (parsed.protocol === "wss:") {
    parsed.protocol = "https:";
  }

  let authCredentials: { username: string; password: string } | null = null;
  if (parsed.username || parsed.password) {
    authCredentials = {
      username: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
    };
    parsed.username = "";
    parsed.password = "";
  }

  parsed.pathname = parsed.pathname.replace(/\/ws\/?$/, "/");

  const baseUrl = parsed.origin;
  const authHeader = authCredentials
    ? `Basic ${btoa(`${authCredentials.username}:${authCredentials.password}`)}`
    : null;

  return { baseUrl, authHeader, authCredentials };
}

export function buildDownloadUrl(
  baseUrl: string,
  token: string,
  _authCredentials: { username: string; password: string } | null,
): string {
  const url = new URL("/api/files/download", baseUrl);
  url.searchParams.set("token", token);
  return url.toString();
}

/**
 * Fetches the file instead of navigating to it. The app runs on another origin than the host
 * (paseo://app on desktop), so a link to the download URL navigates the whole window, and any
 * response that is not the file (a proxy's 401 page, a 404) replaces the app.
 */
async function fetchDownload(fetchFile: typeof fetch, url: string): Promise<Blob> {
  let response: Response;
  try {
    // Send the same cookies the host's WebSocket handshake sends, so a proxy in front of the
    // host lets the download through. Refuse redirects: a proxy that redirects to a login page
    // would otherwise be saved as the file.
    response = await fetchFile(url, { credentials: "include", redirect: "error" });
  } catch {
    throw new Error(i18n.t("downloads.failed"));
  }
  if (!response.ok) {
    throw new Error(i18n.t("downloads.httpFailed", { status: response.status }));
  }
  try {
    // The body streams after the headers, so the connection can still drop here.
    return await response.blob();
  } catch {
    throw new Error(i18n.t("downloads.failed"));
  }
}

/**
 * Saves bytes read over the session. Web and Electron hand them to the browser's download
 * manager and return `null`; native writes the file and returns its URI for the share sheet.
 */
async function saveDownloadedBytes({
  bytes,
  fileName,
  mimeType,
}: DownloadedBytes): Promise<string | null> {
  if (isWeb) {
    const buffer = new ArrayBuffer(bytes.byteLength);
    new Uint8Array(buffer).set(bytes);
    saveBrowserFile(new Blob([buffer], { type: mimeType ?? "application/octet-stream" }), fileName);
    return null;
  }
  // Resolve and write in one tick so two downloads of the same name cannot pick the same path.
  const targetFile = resolveDownloadTargetFile(fileName);
  targetFile.write(bytes);
  return targetFile.uri;
}

async function shareSavedFile(
  uri: string,
  mimeType: string | null,
  fileName: string,
  isActive: () => boolean,
): Promise<void> {
  if (!(await Sharing.isAvailableAsync())) throw new Error(i18n.t("downloads.saveUnavailable"));
  await shareNativeFile(
    Sharing,
    uri,
    {
      mimeType: mimeType ?? undefined,
      dialogTitle: fileName
        ? i18n.t("downloads.shareFileNamed", { fileName })
        : i18n.t("downloads.shareFile"),
    },
    isActive,
  );
}

function saveBrowserFile(file: Blob, fileName: string) {
  if (typeof document === "undefined") {
    return;
  }

  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.rel = "noopener";
  document.body.appendChild(link);
  link.click();
  link.remove();
  // The browser may still be reading the blob while its save prompt is open.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function resolveDownloadTargetFile(fileName: string): FSFile {
  const directory = Paths.cache ?? Paths.document;
  if (!directory) {
    throw new Error("No download directory available.");
  }

  const safeName = sanitizeDownloadFileName(fileName);
  const split = splitFileName(safeName);
  let targetFile = new FSFile(directory, safeName);
  let suffix = 1;

  while (targetFile.exists) {
    targetFile = new FSFile(directory, `${split.base} (${suffix})${split.ext}`);
    suffix += 1;
  }
  // Reserve before the first await so concurrent downloads cannot choose the same name.
  targetFile.create();
  return targetFile;
}

function sanitizeDownloadFileName(fileName: string): string {
  const trimmed = fileName.trim();
  if (!trimmed || trimmed === "." || trimmed === "..") {
    return "download";
  }
  return trimmed.replace(/[\\/:*?"<>|]+/g, "_");
}

function splitFileName(fileName: string): { base: string; ext: string } {
  const lastDot = fileName.lastIndexOf(".");
  if (lastDot <= 0) {
    return { base: fileName, ext: "" };
  }
  return {
    base: fileName.slice(0, lastDot),
    ext: fileName.slice(lastDot),
  };
}

export function formatSpeed(bytesPerSecond: number): string {
  if (bytesPerSecond < 1024) {
    return `${Math.round(bytesPerSecond)} B/s`;
  }
  if (bytesPerSecond < 1024 * 1024) {
    return `${(bytesPerSecond / 1024).toFixed(1)} KB/s`;
  }
  return `${(bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s`;
}

export function formatEta(seconds: number): string {
  if (seconds < 1) {
    return "< 1s";
  }
  if (seconds < 60) {
    return `${Math.round(seconds)}s`;
  }
  const mins = Math.floor(seconds / 60);
  const secs = Math.round(seconds % 60);
  return `${mins}m ${secs}s`;
}
