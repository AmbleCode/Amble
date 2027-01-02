// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import path from "node:path";
import type pino from "pino";
import { basename, join, relative, resolve, sep } from "node:path";
import type { FileCheckpointRequest } from "@getpaseo/protocol/file-checkpoints";
import { DownloadTransfers } from "../../file-download/index.js";
import { FileCheckpoints } from "../../file-explorer/checkpoints.js";
import type { SessionDelivery } from "../owned-subscriptions/index.js";
import type { FileVersion, UploadedFileAttachment } from "@getpaseo/protocol/messages";
import { getErrorMessage } from "@getpaseo/protocol/error-utils";
import {
  encodeFileTransferFrame,
  FileTransferOpcode,
  type FileTransferFrame,
} from "@getpaseo/protocol/binary-frames/index";
import type {
  FileDownloadTokenRequest,
  FileEntryCreateRequest,
  FileEntryDeleteRequest,
  FileEntryDuplicateRequest,
  FileEntryRenameRequest,
  FileExplorerRequest,
  FilesSearchRequest,
  FileUploadRequest,
  FileTransferCommitRequest,
  FileSubscribeRequest,
  FileUnsubscribeRequest,
  FileWriteRequest,
  SessionInboundMessage,
  SessionOutboundMessage,
} from "../../messages.js";
import {
  commitReceivedFile,
  discardReceivedFile,
  UPLOAD_ID_PATTERN,
} from "../../../features/file-previews/file-transfer/index.js";
import { FileUploadStore } from "../../file-upload/index.js";
import type { DownloadTokenStore } from "../../file-download/token-store.js";
import {
  createExplorerEntry,
  importExplorerFile,
  deleteExplorerEntry,
  duplicateExplorerEntry,
  getDownloadableFileInfo,
  getExplorerFileVersion,
  listDirectoryEntries,
  MAX_EXPLORER_INLINE_FILE_BYTES,
  readExplorerFile,
  renameExplorerEntry,
  streamExplorerFile,
  writeExplorerSpreadsheet,
} from "../../file-explorer/service.js";
import type { FileObserver } from "../../file-explorer/observer.js";
import { searchWorkspaceFiles } from "../../file-explorer/workspace-search.js";
import { exportMarkdownReport } from "../../../features/file-previews/report-export/index.js";
import { getProjectIcon } from "../../../utils/project-icon.js";
import { DAEMON_STATE_ACCESS_MESSAGE, type DaemonStateGuard } from "../../daemon-state-guard.js";

/**
 * What a workspace file-access request reaches outside its own domain: the
 * outbound message channel (text + binary). `hasBinaryChannel` gates the
 * binary file-explorer transfer path the same way the terminal subsystem does
 * — old clients without a binary channel fall back to inline JSON file content.
 */
export interface WorkspaceFilesSessionHost {
  emit(msg: SessionOutboundMessage, source?: object): void;
  emitBinary(frame: Uint8Array, source?: object): Promise<void>;
  hasBinaryChannel(): boolean;
  /** Live host authority for a file mutation; absent admits it (permission gates run first). */
  authorizeFileMutation?(
    request: FileWriteRequest | FileCheckpointRequest | FileImportRequest,
  ): Promise<boolean>;
  /** Live host authority to read a file for a download token or thumbnail; absent admits it. */
  authorizeFileRead?(request: FileDownloadTokenRequest): Promise<boolean>;
  /** The receiving host's Files permission; absent denies inbound transfers. */
  authorizeFileTransfer?(): boolean;
  retainWorkspaceDemand(key: string, cwd: string): () => void;
}

/** Stable sender-facing reasons; they name no setting or path on this computer. */
const FILE_TRANSFER_DENIAL_REASONS = {
  disabled: "RECEIVER_FILES_OFF",
  role: "RECEIVER_ROLE_NOT_ALLOWED",
  unavailable: "RECEIVER_POLICY_UNAVAILABLE",
} as const;

type FileImportRequest = Extract<SessionInboundMessage, { type: "fs.file.import.request" }>;
type ReportExportRequest = Extract<SessionInboundMessage, { type: "fs.report.export.request" }>;

export interface WorkspaceFilesSessionOptions {
  /** Whether this request source is the local desktop channel; imports are local-only. */
  localFileImport?: (source?: object) => boolean;
  host: WorkspaceFilesSessionHost;
  downloadTokenStore: DownloadTokenStore;
  paseoHome: string;
  daemonState: DaemonStateGuard;
  logger: pino.Logger;
  videoThumbnails?: Pick<
    import("../../../features/remote-desktop/video-thumbnails/index.js").VideoThumbnailCache,
    "get"
  >;
  /** Test seam; production uses the receiving account's Downloads folder. */
  downloadsDirectory?: string;
  /**
   * Identity of the principal this session acts for, stamped onto the download
   * capabilities it issues so a paired device's revocation withdraws them. Absent
   * for the local session, which keeps the documented bearer-capability behavior.
   */
  issuerPrincipalId?: string;
  fileObserver: FileObserver;
}

/**
 * A client's workspace file-access surface: browsing directories, reading file
 * contents (inline JSON or binary frames), receiving uploads, issuing download
 * tokens, and reading project icons. It owns the upload store and reaches no
 * workspace-git, registry, or subscription state — file I/O scoped to a cwd is
 * the whole concern. Every request is refused when its path resolves into the
 * daemon's own state, whatever cwd the client names.
 */
export class WorkspaceFilesSession {
  private readonly host: WorkspaceFilesSessionHost;
  private readonly downloadTokenStore: DownloadTokenStore;
  private readonly logger: pino.Logger;
  private readonly fileUploads: FileUploadStore;
  private readonly fileObserver: FileObserver;
  private readonly localFileImport: WorkspaceFilesSessionOptions["localFileImport"];
  private readonly checkpoints: FileCheckpoints;
  private readonly downloads: DownloadTransfers;
  private readonly videoThumbnails: WorkspaceFilesSessionOptions["videoThumbnails"];
  private readonly downloadsDirectory?: string;
  private readonly issuerPrincipalId?: string;
  private readonly uploadsRoot: string;
  private readonly thumbnailAbort = new AbortController();
  private readonly completedTransfers = new Map<
    string,
    { source: object; path: string; fileName: string; size: number; expiresAt: number }
  >();
  private disposed = false;
  private readonly daemonState: DaemonStateGuard;

  constructor(options: WorkspaceFilesSessionOptions) {
    this.host = options.host;
    this.localFileImport = options.localFileImport;
    this.downloadTokenStore = options.downloadTokenStore;
    this.logger = options.logger;
    this.fileUploads = new FileUploadStore({ paseoHome: options.paseoHome });
    this.fileObserver = options.fileObserver;
    this.checkpoints = new FileCheckpoints(options.paseoHome);
    this.videoThumbnails = options.videoThumbnails;
    this.downloadsDirectory = options.downloadsDirectory;
    this.issuerPrincipalId = options.issuerPrincipalId;
    this.downloads = new DownloadTransfers(options.downloadTokenStore, options.issuerPrincipalId);
    this.uploadsRoot = join(options.paseoHome, "uploads");
    this.daemonState = options.daemonState;
  }

  private reachesDaemonState(cwd: string, relativePath: string): boolean {
    return this.daemonState.reachesDaemonState({ cwd, relativePath });
  }

  private assertOutsideDaemonState(cwd: string, relativePath: string): void {
    if (this.reachesDaemonState(cwd, relativePath)) throw new Error(DAEMON_STATE_ACCESS_MESSAGE);
  }

  /** The caller already authorized one queue entry; never accept a client-supplied path here. */
  async issueQueuedUploadToken(attachment: UploadedFileAttachment): Promise<{
    token: string;
    fileName: string;
    mimeType: string;
    size: number;
  } | null> {
    if (
      !/^upload_[a-f0-9-]{36}$/.test(attachment.id) ||
      attachment.fileName !== basename(attachment.fileName)
    )
      return null;
    const uploadPath = join(this.uploadsRoot, attachment.id, attachment.fileName);
    if (resolve(attachment.path) !== resolve(uploadPath)) return null;
    try {
      const info = await getDownloadableFileInfo({
        root: this.uploadsRoot,
        relativePath: relative(this.uploadsRoot, uploadPath),
      });
      if (info.size !== attachment.size) return null;
      const token = this.downloadTokenStore.issueToken({
        root: this.uploadsRoot,
        revision: info.revision,
        path: info.path,
        absolutePath: info.absolutePath,
        fileName: info.fileName,
        mimeType: info.mimeType,
        size: info.size,
        ...(this.issuerPrincipalId ? { issuerPrincipalId: this.issuerPrincipalId } : {}),
      });
      return {
        token: token.token,
        fileName: token.fileName,
        mimeType: token.mimeType,
        size: token.size,
      };
    } catch {
      return null;
    }
  }

  async handleFileSubscribeRequest(
    request: FileSubscribeRequest,
    ownership: SessionDelivery,
  ): Promise<void> {
    let bootstrap: ReturnType<FileObserver["subscribe"]> | undefined;
    let releaseDemand: (() => void) | undefined;
    const owner = ownership.begin(
      "files",
      request.subscriptionId,
      async () => {
        releaseDemand?.();
        await bootstrap?.then(
          (subscription) => subscription.unsubscribe(),
          () => undefined,
        );
      },
      `file:${request.subscriptionId}`,
    );
    if (!owner.signal.aborted) {
      releaseDemand = this.host.retainWorkspaceDemand(`file:${owner.id}`, request.cwd);
    }
    let ready = false;
    let pending: FileVersion | null = null;
    const emitVersion = (version: FileVersion) =>
      owner.emit({
        type: "fs.file.update",
        payload: { subscriptionId: owner.responseId, version },
      });
    try {
      this.assertOutsideDaemonState(request.cwd, request.path);
      bootstrap = this.fileObserver.subscribe(
        { cwd: request.cwd, path: request.path },
        (version) => {
          if (owner.signal.aborted) return;
          if (ready) emitVersion(version);
          else pending = version;
        },
      );
      const subscription = await bootstrap;
      if (owner.signal.aborted) {
        subscription.unsubscribe();
        return;
      }
      this.host.emit({
        type: "fs.file.subscribe.response",
        payload: {
          subscriptionId: owner.responseId,
          initial: subscription.initial,
          requestId: request.requestId,
        },
      });
      ready = true;
      if (pending) emitVersion(pending);
    } catch (error) {
      await owner.release();
      this.host.emit({
        type: "fs.file.subscribe.response",
        payload: {
          subscriptionId: owner.responseId,
          initial: {
            status: "error",
            cwd: request.cwd,
            path: request.path,
            error: getErrorMessage(error),
          },
          requestId: request.requestId,
        },
      });
    }
  }

  async handleFileUnsubscribeRequest(
    request: FileUnsubscribeRequest,
    ownership: SessionDelivery,
  ): Promise<void> {
    await ownership.release(request.subscriptionId);
    this.host.emit({
      type: "fs.file.unsubscribe.response",
      payload: { subscriptionId: request.subscriptionId, requestId: request.requestId },
    });
  }

  async handleFileWriteRequest(request: FileWriteRequest): Promise<void> {
    if (this.reachesDaemonState(request.cwd, request.path)) {
      this.host.emit({
        type: "fs.file.write.response",
        payload: {
          result: { status: "error", error: DAEMON_STATE_ACCESS_MESSAGE },
          requestId: request.requestId,
        },
      });
      return;
    }
    const result =
      request.contentEncoding === "xlsx-base64"
        ? await writeExplorerSpreadsheet({
            root: request.cwd,
            relativePath: request.path,
            content: request.content,
            expectedRevision: request.expectedRevision,
            authorizeWrite: () => this.authorizeMutation(request),
          })
        : await this.checkpoints.write({
            root: request.cwd,
            relativePath: request.path,
            content: request.content,
            contentEncoding: request.contentEncoding,
            expectedModifiedAt: request.expectedModifiedAt,
            expectedRevision: request.expectedRevision,
            authorizeWrite: () => this.authorizeMutation(request),
          });
    this.host.emit({
      type: "fs.file.write.response",
      payload: { result, requestId: request.requestId },
    });
  }

  async handleFileCheckpointRequest(request: FileCheckpointRequest): Promise<void> {
    const result = await this.checkpoints.execute(request, () => this.authorizeMutation(request));
    this.host.emit({
      type: "fs.file.checkpoint.response",
      payload: { requestId: request.requestId, result },
    });
  }

  private async authorizeMutation(
    request: FileWriteRequest | FileCheckpointRequest | FileImportRequest,
  ): Promise<boolean> {
    if (this.disposed) return false;
    const allowed = (await this.host.authorizeFileMutation?.(request)) ?? true;
    return !this.disposed && allowed;
  }

  async handleFileImportRequest(request: FileImportRequest, source?: object): Promise<void> {
    const authorize = () => this.authorizeMutation(request);
    const result =
      this.localFileImport?.(source) === true && (await authorize())
        ? await importExplorerFile({
            root: request.cwd,
            relativePath: request.path,
            contentBase64: request.contentBase64,
            expectedRevision: request.expectedRevision,
            authorizeWrite: authorize,
          })
        : { status: "error" as const, revision: null, error: "FILE_IMPORT_LOCAL_ONLY" };
    this.host.emit(
      {
        type: "fs.file.import.response",
        payload: { requestId: request.requestId, ...result },
      },
      source,
    );
  }

  async handleReportExportRequest(request: ReportExportRequest, source?: object): Promise<void> {
    let result: Awaited<ReturnType<typeof exportMarkdownReport>>;
    if (this.reachesDaemonState(request.cwd, request.path)) {
      result = { path: null, error: "failed", detail: DAEMON_STATE_ACCESS_MESSAGE };
    } else {
      try {
        result = await exportMarkdownReport(request);
      } catch (error) {
        this.logger.warn({ err: error }, "Report export failed");
        result = { path: null, error: "failed", detail: getErrorMessage(error) };
      }
    }
    this.host.emit(
      {
        type: "fs.report.export.response",
        payload: { requestId: request.requestId, ...result },
      },
      source,
    );
  }

  dispose(): void {
    this.disposed = true;
    this.thumbnailAbort.abort();
    this.downloads.dispose();
  }

  async handleFileEntryCreateRequest(request: FileEntryCreateRequest): Promise<void> {
    const targetPath = path.join(request.parentPath, request.name);
    const result =
      this.reachesDaemonState(request.cwd, request.parentPath) ||
      this.reachesDaemonState(request.cwd, targetPath)
        ? DAEMON_STATE_REFUSAL
        : await createExplorerEntry({
            root: request.cwd,
            parentPath: request.parentPath,
            name: request.name,
            kind: request.kind,
          });
    this.host.emit({
      type: "fs.entry.create.response",
      payload: {
        cwd: request.cwd,
        parentPath: request.parentPath,
        path: result.status === "ok" ? result.path : null,
        success: result.status === "ok",
        error: result.status === "ok" ? null : result.error,
        requestId: request.requestId,
      },
    });
  }

  async handleFileEntryRenameRequest(request: FileEntryRenameRequest): Promise<void> {
    const renamedPath = path.join(path.dirname(request.path), request.name);
    const result =
      this.reachesDaemonState(request.cwd, request.path) ||
      this.reachesDaemonState(request.cwd, renamedPath)
        ? DAEMON_STATE_REFUSAL
        : await renameExplorerEntry({
            root: request.cwd,
            relativePath: request.path,
            name: request.name,
          });
    this.host.emit({
      type: "fs.entry.rename.response",
      payload: {
        cwd: request.cwd,
        path: request.path,
        renamedPath: result.status === "ok" ? result.path : null,
        success: result.status === "ok",
        error: result.status === "ok" ? null : result.error,
        requestId: request.requestId,
      },
    });
  }

  async handleFileEntryDuplicateRequest(request: FileEntryDuplicateRequest): Promise<void> {
    const result = this.reachesDaemonState(request.cwd, request.path)
      ? DAEMON_STATE_REFUSAL
      : await duplicateExplorerEntry({
          root: request.cwd,
          relativePath: request.path,
        });
    this.host.emit({
      type: "fs.entry.duplicate.response",
      payload: {
        cwd: request.cwd,
        path: request.path,
        duplicatedPath: result.status === "ok" ? result.path : null,
        success: result.status === "ok",
        error: result.status === "ok" ? null : result.error,
        requestId: request.requestId,
      },
    });
  }

  async handleFileEntryDeleteRequest(request: FileEntryDeleteRequest): Promise<void> {
    const result = this.reachesDaemonState(request.cwd, request.path)
      ? DAEMON_STATE_REFUSAL
      : await deleteExplorerEntry({
          root: request.cwd,
          relativePath: request.path,
        });
    this.host.emit({
      type: "fs.entry.delete.response",
      payload: {
        cwd: request.cwd,
        path: request.path,
        success: result.status === "ok",
        error: result.status === "ok" ? null : result.error,
        requestId: request.requestId,
      },
    });
  }

  async handleFilesSearchRequest(request: FilesSearchRequest, source?: object): Promise<void> {
    const { cwd: workspaceCwd, query, requestId } = request;
    const cwd = workspaceCwd.trim();
    if (!cwd) {
      this.host.emit(
        {
          type: "files.search.response",
          payload: {
            results: [],
            scanned: 0,
            skipped: 0,
            truncated: false,
            error: "cwd is required",
            requestId,
          },
        },
        source,
      );
      return;
    }

    try {
      const result = await searchWorkspaceFiles({
        cwd,
        query,
        mode: request.mode === "text" ? "text" : "files",
        matchCase: request.matchCase,
        wholeWord: request.wholeWord,
        regex: request.regex,
        scope: request.scope,
        limit: request.limit,
      });
      this.host.emit(
        { type: "files.search.response", payload: { ...result, error: null, requestId } },
        source,
      );
    } catch (error) {
      this.logger.error(
        { err: error, cwd, query },
        `Failed to search workspace files for workspace ${cwd}`,
      );
      this.host.emit(
        {
          type: "files.search.response",
          payload: {
            results: [],
            scanned: 0,
            skipped: 0,
            truncated: false,
            error: getErrorMessage(error),
            requestId,
          },
        },
        source,
      );
    }
  }

  async handleFileExplorerRequest(request: FileExplorerRequest, source?: object): Promise<void> {
    const { cwd: workspaceCwd, path: requestedPath = ".", mode, requestId } = request;
    const cwd = workspaceCwd.trim();
    if (!cwd) {
      this.host.emit(
        {
          type: "file_explorer_response",
          payload: {
            cwd: workspaceCwd,
            path: requestedPath,
            mode,
            directory: null,
            file: null,
            error: "cwd is required",
            requestId,
          },
        },
        source,
      );
      return;
    }

    try {
      this.assertOutsideDaemonState(cwd, requestedPath);
      if (mode === "list") {
        const listed = await listDirectoryEntries({
          root: cwd,
          relativePath: requestedPath,
        });
        const directory = {
          ...listed,
          entries: listed.entries.filter((entry) => !this.reachesDaemonState(cwd, entry.path)),
        };

        this.host.emit(
          {
            type: "file_explorer_response",
            payload: {
              cwd,
              path: directory.path,
              mode,
              directory,
              file: null,
              error: null,
              requestId,
            },
          },
          source,
        );
        return;
      }

      if (request.ifRevision) {
        const version = await getExplorerFileVersion({
          root: cwd,
          relativePath: requestedPath,
        });
        if (version.status === "ready") {
          if (request.maxBytes && version.size > request.maxBytes) {
            throw new Error("File is too large to display");
          }
          if (version.revision === request.ifRevision) {
            this.host.emit(
              {
                type: "file_explorer_response",
                payload: {
                  cwd,
                  path: version.path,
                  mode,
                  directory: null,
                  file: null,
                  error: null,
                  requestId,
                  notModified: true,
                  revision: version.revision,
                  modifiedAt: version.modifiedAt,
                  size: version.size,
                  mimeType: version.mimeType,
                  kind: version.kind,
                },
              },
              source,
            );
            return;
          }
        }
      } else if (request.maxBytes) {
        const file = await getDownloadableFileInfo({ root: cwd, relativePath: requestedPath });
        if (file.size > request.maxBytes) {
          throw new Error("File is too large to display");
        }
      }
      if (request.acceptBinary && this.host.hasBinaryChannel()) {
        await streamExplorerFile({ root: cwd, relativePath: requestedPath }, async (file) => {
          await this.host.emitBinary(
            encodeFileTransferFrame({
              opcode: FileTransferOpcode.FileBegin,
              requestId,
              metadata: {
                mime: file.mimeType,
                size: file.size,
                encoding: file.encoding,
                modifiedAt: file.modifiedAt,
                revision: file.revision,
              },
            }),
            source,
          );
          for await (const chunk of file.chunks) {
            await this.host.emitBinary(
              encodeFileTransferFrame({
                opcode: FileTransferOpcode.FileChunk,
                requestId,
                payload: chunk,
              }),
              source,
            );
          }
          await this.host.emitBinary(
            encodeFileTransferFrame({
              opcode: FileTransferOpcode.FileEnd,
              requestId,
            }),
            source,
          );
        });
      } else {
        const file = await readExplorerFile({
          root: cwd,
          relativePath: requestedPath,
          maxInlineBytes: MAX_EXPLORER_INLINE_FILE_BYTES,
        });

        this.host.emit(
          {
            type: "file_explorer_response",
            payload: {
              cwd,
              path: file.path,
              mode,
              directory: null,
              file,
              error: null,
              requestId,
            },
          },
          source,
        );
      }
    } catch (error) {
      this.logger.error(
        { err: error, cwd, path: requestedPath },
        `Failed to fulfill file explorer request for workspace ${cwd}`,
      );
      this.host.emit(
        {
          type: "file_explorer_response",
          payload: {
            cwd,
            path: requestedPath,
            mode,
            directory: null,
            file: null,
            error: getErrorMessage(error),
            requestId,
          },
        },
        source,
      );
    }
  }

  handleFileUploadRequest(
    request: FileUploadRequest,
    ownership: SessionDelivery,
    transferAllowed = true,
    denialReason: "disabled" | "role" | "unavailable" | null = null,
  ): void {
    if (request.purpose === "file-transfer" && !transferAllowed) {
      this.host.emit(
        {
          type: "file.upload.response",
          payload: {
            requestId: request.requestId,
            file: null,
            error: "FILE_TRANSFER_DENIED",
            // Additive: older senders ignore it and still see the same error code.
            ...(denialReason ? { reason: FILE_TRANSFER_DENIAL_REASONS[denialReason] } : {}),
          },
        },
        ownership.currentSource,
      );
      return;
    }
    let cancel: (() => Promise<void>) | undefined;
    const operation = ownership.operation(
      (message) =>
        message.type === "file.upload.response" && message.payload.requestId === request.requestId,
      () => cancel?.(),
    );
    const source = operation.source;
    cancel = this.fileUploads.beginUpload(request, source, (response) => {
      if (response?.payload.file && request.purpose === "file-transfer")
        this.rememberCompletedTransfer(source, response.payload.file);
      if (response) operation.emit(response);
      void operation
        .release()
        .catch((error) => this.logger.error({ err: error }, "Upload cleanup failed"));
    });
  }

  private rememberCompletedTransfer(
    source: object,
    file: { id: string; fileName: string; path: string; size: number },
  ): void {
    const now = Date.now();
    for (const [uploadId, entry] of this.completedTransfers)
      if (entry.expiresAt <= now) this.completedTransfers.delete(uploadId);
    if (!UPLOAD_ID_PATTERN.test(file.id)) return;
    if (this.completedTransfers.size >= 64)
      this.completedTransfers.delete(this.completedTransfers.keys().next().value!);
    this.completedTransfers.set(file.id, {
      source,
      path: file.path,
      fileName: file.fileName,
      size: file.size,
      expiresAt: now + 15 * 60_000,
    });
  }

  async handleFileTransferCommit(
    request: FileTransferCommitRequest,
    ownership: SessionDelivery,
  ): Promise<void> {
    const source = ownership.currentSource;
    const entry = this.completedTransfers.get(request.uploadId);
    const denied = () =>
      this.host.emit(
        {
          type: "file.transfer.commit.response",
          payload: {
            requestId: request.requestId,
            status: "denied" as const,
            code: "FILE_TRANSFER_DENIED" as const,
          },
        },
        source,
      );
    if (
      !source ||
      !this.host.authorizeFileTransfer?.() ||
      !entry ||
      entry.expiresAt <= Date.now() ||
      entry.source !== source ||
      entry.fileName !== request.fileName ||
      entry.size !== request.size ||
      resolve(entry.path) !== resolve(join(this.uploadsRoot, request.uploadId, request.fileName))
    ) {
      if (entry?.source === source)
        await discardReceivedFile({
          uploadsRoot: this.uploadsRoot,
          uploadId: request.uploadId,
        });
      denied();
      return;
    }
    const result = await commitReceivedFile({
      uploadsRoot: this.uploadsRoot,
      ...(this.downloadsDirectory ? { downloadsDirectory: this.downloadsDirectory } : {}),
      uploadId: request.uploadId,
      fileName: request.fileName,
      size: request.size,
      sha256: request.sha256,
    });
    if (result.status === "saved") {
      this.completedTransfers.delete(request.uploadId);
      this.host.emit(
        {
          type: "file.transfer.commit.response",
          payload: {
            requestId: request.requestId,
            status: "saved",
            fileName: result.fileName,
            size: result.size,
            path: result.path,
          },
        },
        source,
      );
      return;
    }
    if (result.status === "denied" && entry.source === source)
      await discardReceivedFile({
        uploadsRoot: this.uploadsRoot,
        uploadId: request.uploadId,
      });
    this.host.emit(
      {
        type: "file.transfer.commit.response",
        payload: {
          requestId: request.requestId,
          status: result.status,
          code: result.code,
        },
      },
      source,
    );
  }

  async handleFileTransferFrame(frame: FileTransferFrame, source: object): Promise<void> {
    await this.fileUploads.receiveFrame(frame, source);
  }

  async handleProjectIconRequest(
    request: Extract<SessionInboundMessage, { type: "project_icon_request" }>,
  ): Promise<void> {
    const { cwd: workspaceCwd, requestId } = request;
    const cwd = workspaceCwd.trim();
    if (!cwd) {
      this.host.emit({
        type: "project_icon_response",
        payload: {
          cwd: workspaceCwd,
          icon: null,
          error: "cwd is required",
          requestId,
        },
      });
      return;
    }

    try {
      this.assertOutsideDaemonState(cwd, ".");
      const icon = await getProjectIcon(cwd, { daemonState: this.daemonState });
      this.host.emit({
        type: "project_icon_response",
        payload: {
          cwd,
          icon,
          error: null,
          requestId,
        },
      });
    } catch (error) {
      this.host.emit({
        type: "project_icon_response",
        payload: {
          cwd,
          icon: null,
          error: getErrorMessage(error),
          requestId,
        },
      });
    }
  }

  async handleDownloadRequest(
    request: Extract<SessionInboundMessage, { type: "file.download.request" }>,
    ownership: SessionDelivery,
  ) {
    const result = await this.downloads.request(
      request.command,
      ownership.currentSource!,
      ownership.requestSignal,
    );
    this.host.emit({
      type: "file.download.response",
      payload: { requestId: request.requestId, result },
    });
  }

  async handleFileDownloadTokenRequest(
    request: FileDownloadTokenRequest,
    signal?: AbortSignal,
  ): Promise<void> {
    if (request.thumbnail === true) {
      await this.handleVideoThumbnailRequest(request, signal);
      return;
    }
    if (request.uploadPath !== undefined) {
      await this.handleUploadDownloadTokenRequest(request);
      return;
    }
    const { cwd: workspaceCwd, path: requestedPath, requestId } = request;
    const cwd = workspaceCwd.trim();
    if (!cwd) {
      this.host.emit({
        type: "file_download_token_response",
        payload: {
          cwd: workspaceCwd,
          path: requestedPath,
          token: null,
          fileName: null,
          mimeType: null,
          size: null,
          error: "cwd is required",
          requestId,
        },
      });
      return;
    }

    this.logger.debug(
      { cwd, path: requestedPath },
      `Handling file download token request for workspace ${cwd} (${requestedPath})`,
    );

    try {
      this.assertOutsideDaemonState(cwd, requestedPath);
      const info = await getDownloadableFileInfo({
        root: cwd,
        relativePath: requestedPath,
      });

      const entry = this.downloadTokenStore.issueToken({
        root: cwd,
        revision: info.revision,
        path: info.path,
        absolutePath: info.absolutePath,
        fileName: info.fileName,
        mimeType: info.mimeType,
        size: info.size,
        ...(this.issuerPrincipalId ? { issuerPrincipalId: this.issuerPrincipalId } : {}),
      });

      this.host.emit({
        type: "file_download_token_response",
        payload: {
          cwd,
          path: info.path,
          token: entry.token,
          fileName: entry.fileName,
          mimeType: entry.mimeType,
          size: entry.size,
          error: null,
          requestId,
        },
      });
    } catch (error) {
      this.logger.error(
        { err: error, cwd, path: requestedPath },
        `Failed to issue download token for workspace ${cwd}`,
      );
      this.host.emit({
        type: "file_download_token_response",
        payload: {
          cwd,
          path: requestedPath,
          token: null,
          fileName: null,
          mimeType: null,
          size: null,
          error: getErrorMessage(error),
          requestId,
        },
      });
    }
  }

  private async handleVideoThumbnailRequest(
    request: FileDownloadTokenRequest,
    sourceSignal?: AbortSignal,
  ): Promise<void> {
    const signal = sourceSignal
      ? AbortSignal.any([sourceSignal, this.thumbnailAbort.signal])
      : this.thumbnailAbort.signal;
    const authorize = async () =>
      !this.disposed &&
      !signal.aborted &&
      this.downloadTokenStore.issuerIsAuthorized(this.issuerPrincipalId) &&
      ((await this.host.authorizeFileRead?.(request)) ?? true);
    const payload = {
      cwd: request.cwd,
      path: request.path,
      requestId: request.requestId,
      token: null,
      fileName: null,
      mimeType: null,
      size: null,
      thumbnail: null,
    };
    try {
      if (!this.videoThumbnails || !(await authorize())) throw new Error("DOWNLOAD_DENIED");
      let root = request.cwd.trim();
      let relativePath = request.path;
      if (request.uploadPath !== undefined) {
        root = this.uploadsRoot;
        const absolute = resolve(request.uploadPath);
        if (!absolute.startsWith(`${root}${sep}`)) throw new Error("DOWNLOAD_DENIED");
        relativePath = relative(root, absolute);
      }
      if (!root) throw new Error("DOWNLOAD_DENIED");
      const result = await this.videoThumbnails.get({ root, relativePath, signal, authorize });
      if (!(await authorize())) throw new Error("DOWNLOAD_DENIED");
      this.host.emit({
        type: "file_download_token_response",
        payload: {
          ...payload,
          path: result.info.path,
          fileName: result.info.fileName,
          mimeType: result.info.mimeType,
          size: result.info.size,
          thumbnail: result.uri,
          error: null,
        },
      });
    } catch (error) {
      if (signal.aborted || this.disposed) return;
      const code =
        error instanceof Error && ["DOWNLOAD_CHANGED", "DOWNLOAD_LIMIT"].includes(error.message)
          ? error.message
          : "DOWNLOAD_DENIED";
      this.host.emit({
        type: "file_download_token_response",
        payload: { ...payload, error: code },
      });
    }
  }

  /**
   * Serves a download token for one of the daemon's own uploads. Chat attachments
   * carry an absolute host path, so the only accepted paths are files inside the
   * upload store's root; everything else is refused with the same error the
   * workspace path uses for a missing file.
   */
  private async handleUploadDownloadTokenRequest(request: FileDownloadTokenRequest): Promise<void> {
    const { requestId } = request;
    const uploadPath = (request.uploadPath ?? "").trim();
    const emitFailure = (error: string) => {
      this.host.emit({
        type: "file_download_token_response",
        payload: {
          cwd: "",
          path: uploadPath,
          token: null,
          fileName: null,
          mimeType: null,
          size: null,
          error,
          requestId,
        },
      });
    };

    const uploadsRoot = this.uploadsRoot;
    const absolutePath = resolve(uploadPath);
    const rootPrefix = uploadsRoot.endsWith(sep) ? uploadsRoot : `${uploadsRoot}${sep}`;
    if (!uploadPath || !absolutePath.startsWith(rootPrefix)) {
      emitFailure("Upload not found");
      return;
    }

    try {
      const info = await getDownloadableFileInfo({
        root: uploadsRoot,
        relativePath: relative(uploadsRoot, absolutePath),
      });
      const entry = this.downloadTokenStore.issueToken({
        root: this.uploadsRoot,
        revision: info.revision,
        path: info.path,
        absolutePath: info.absolutePath,
        fileName: info.fileName,
        mimeType: info.mimeType,
        size: info.size,
        ...(this.issuerPrincipalId ? { issuerPrincipalId: this.issuerPrincipalId } : {}),
      });
      this.host.emit({
        type: "file_download_token_response",
        payload: {
          cwd: "",
          path: info.path,
          token: entry.token,
          fileName: entry.fileName,
          mimeType: entry.mimeType,
          size: entry.size,
          error: null,
          requestId,
        },
      });
    } catch (error) {
      this.logger.error({ err: error, uploadPath }, "Failed to issue upload download token");
      emitFailure(getErrorMessage(error));
    }
  }
}

const DAEMON_STATE_REFUSAL = { status: "error", error: DAEMON_STATE_ACCESS_MESSAGE } as const;
