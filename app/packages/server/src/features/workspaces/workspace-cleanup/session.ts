import type { Logger } from "pino";
import {
  WORKSPACE_CLEANUP_ERROR_CODES,
  WorkspaceCleanupCancelRequestSchema,
  WorkspaceCleanupCancelResponseSchema,
  WorkspaceCleanupRemoveRequestSchema,
  WorkspaceCleanupRemoveResponseSchema,
  WorkspaceCleanupScanRequestSchema,
  WorkspaceCleanupScanResponseSchema,
  type WorkspaceCleanupErrorCode,
  type WorkspaceCleanupOutboundMessage,
  type WorkspaceCleanupScanRequest,
  type WorkspaceCleanupRemoveRequest,
  type WorkspaceCleanupCancelRequest,
} from "@getpaseo/protocol/workspace-cleanup";
import {
  WorkspaceCleanupCancelledError,
  WorkspaceCleanupDeniedError,
  WorkspaceCleanupInvalidSelectionError,
} from "./errors.js";
import type { WorkspaceCleanupService } from "./service.js";

export interface WorkspaceCleanupRpcError {
  type: "rpc_error";
  payload: {
    requestId: string;
    requestType: string;
    code: string;
    error: string;
  };
}

export interface WorkspaceCleanupSessionHost {
  emit(message: WorkspaceCleanupOutboundMessage | WorkspaceCleanupRpcError): void;
  /** False after the host disposed this session. Late replies are dropped. */
  isActive?(): boolean;
}

export interface WorkspaceCleanupSessionAuthorization {
  canScan(): boolean;
  canRemove(): boolean;
}

export interface WorkspaceCleanupSessionOptions {
  host: WorkspaceCleanupSessionHost;
  logger: Logger;
  authorization: WorkspaceCleanupSessionAuthorization;
  service: WorkspaceCleanupService;
}

interface InboundRequest {
  type: string;
  requestId: string;
}

const DENIAL_MESSAGE = "Workspace cleanup requires workspace access on this computer.";
const BUSY_MESSAGE = "Another cleanup request is already running. Wait for it to finish.";
const FAILED_MESSAGE = "The workspace cleanup request failed. Try again.";
const INVALID_MESSAGE = "The workspace cleanup request was invalid.";
const CANCELLED_MESSAGE = "The workspace cleanup request was cancelled.";

/**
 * Session boundary. The router must still map these message types to
 * `workspace.read`/`workspace.write`; this class re-checks the same authority so
 * a viewer, an app-only grant or a narrower credential cannot reach the
 * scanner or the archive owner.
 */
export class WorkspaceCleanupSession {
  private readonly host: WorkspaceCleanupSessionHost;
  private readonly logger: Logger;
  private readonly authorization: WorkspaceCleanupSessionAuthorization;
  private readonly service: WorkspaceCleanupService;
  private scan: { requestId: string; controller: AbortController } | null = null;
  private remove: { requestId: string; controller: AbortController } | null = null;
  private disposed = false;

  constructor(options: WorkspaceCleanupSessionOptions) {
    this.host = options.host;
    this.logger = options.logger;
    this.authorization = options.authorization;
    this.service = options.service;
  }

  dispose(): void {
    this.disposed = true;
    this.scan?.controller.abort();
    this.remove?.controller.abort();
    this.scan = null;
    this.remove = null;
    this.service.dispose();
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  private active(): boolean {
    if (this.disposed) return false;
    return this.host.isActive?.() !== false;
  }

  private emit(message: WorkspaceCleanupOutboundMessage): void {
    if (!this.active()) return;
    this.host.emit(message);
  }

  private deny(request: InboundRequest): void {
    if (!this.active()) return;
    this.host.emit({
      type: "rpc_error",
      payload: {
        requestId: request.requestId,
        requestType: request.type,
        code: WORKSPACE_CLEANUP_ERROR_CODES.DENIED,
        error: DENIAL_MESSAGE,
      },
    });
  }

  private invalid(request: InboundRequest): void {
    if (!this.active()) return;
    this.host.emit({
      type: "rpc_error",
      payload: {
        requestId: request.requestId,
        requestType: request.type,
        code: WORKSPACE_CLEANUP_ERROR_CODES.INVALID_REQUEST,
        error: INVALID_MESSAGE,
      },
    });
  }

  private busy(request: InboundRequest): void {
    if (!this.active()) return;
    this.host.emit({
      type: "rpc_error",
      payload: {
        requestId: request.requestId,
        requestType: request.type,
        code: WORKSPACE_CLEANUP_ERROR_CODES.BUSY,
        error: BUSY_MESSAGE,
      },
    });
  }

  private fail(request: InboundRequest, error: unknown): void {
    this.logger.error(
      { err: error instanceof Error ? error.name : "unknown", requestType: request.type },
      "Workspace cleanup request failed",
    );
    if (!this.active()) return;
    this.host.emit({
      type: "rpc_error",
      payload: {
        requestId: request.requestId,
        requestType: request.type,
        code: WORKSPACE_CLEANUP_ERROR_CODES.FAILED,
        error: FAILED_MESSAGE,
      },
    });
  }

  async handleScanRequest(raw: WorkspaceCleanupScanRequest | unknown): Promise<void> {
    if (!this.active()) return;
    const correlation = correlate(raw);
    if (!this.authorization.canScan()) {
      this.deny(correlation);
      return;
    }
    const parsed = WorkspaceCleanupScanRequestSchema.safeParse(raw);
    if (!parsed.success) {
      this.invalid(correlation);
      return;
    }
    const request = parsed.data;
    if (this.scan || this.remove) {
      this.busy(request);
      return;
    }

    const controller = new AbortController();
    this.scan = { requestId: request.requestId, controller };
    try {
      const result = await this.service.scan({
        ...(request.projectIds ? { projectIds: request.projectIds } : {}),
        signal: controller.signal,
        onProgress: (progress) => {
          if (!this.isCurrentScan(request.requestId, controller) || controller.signal.aborted) {
            return;
          }
          this.emit({
            type: "workspace.cleanup.scan.progress",
            payload: {
              requestId: request.requestId,
              scanned: progress.scanned,
              total: progress.total,
            },
          });
        },
      });
      if (!this.isCurrentScan(request.requestId, controller)) return;
      const message = WorkspaceCleanupScanResponseSchema.parse({
        type: "workspace.cleanup.scan.response",
        payload: {
          requestId: request.requestId,
          status: result.status,
          scannedAt: result.scannedAt,
          candidates: result.candidates,
          errors: result.errors,
          truncated: result.truncated,
          error: null,
        },
      });
      this.emit(message);
    } catch (error) {
      if (!this.isCurrentScan(request.requestId, controller)) return;
      if (error instanceof WorkspaceCleanupCancelledError) {
        this.emitCancelledScan(request);
      } else if (error instanceof WorkspaceCleanupDeniedError) {
        this.deny(request);
      } else {
        this.fail(request, error);
      }
    } finally {
      if (this.scan?.requestId === request.requestId) this.scan = null;
    }
  }

  async handleRemoveRequest(raw: WorkspaceCleanupRemoveRequest | unknown): Promise<void> {
    if (!this.active()) return;
    const correlation = correlate(raw);
    if (!this.authorization.canRemove()) {
      this.deny(correlation);
      return;
    }
    const parsed = WorkspaceCleanupRemoveRequestSchema.safeParse(raw);
    if (!parsed.success) {
      this.invalid(correlation);
      return;
    }
    const request = parsed.data;
    if (this.scan || this.remove) {
      this.busy(request);
      return;
    }

    const controller = new AbortController();
    this.remove = { requestId: request.requestId, controller };
    try {
      const outcome = await this.service.remove({
        requestId: request.requestId,
        selections: request.selections,
        signal: controller.signal,
        onProgress: (progress) => {
          if (!this.isCurrentRemove(request.requestId, controller) || controller.signal.aborted) {
            return;
          }
          this.emit({
            type: "workspace.cleanup.progress",
            payload: {
              requestId: request.requestId,
              workspaceId: progress.workspaceId,
              phase: progress.phase,
              ...(progress.code ? { code: progress.code } : {}),
            },
          });
        },
      });
      if (!this.isCurrentRemove(request.requestId, controller)) return;
      const message = WorkspaceCleanupRemoveResponseSchema.parse({
        type: "workspace.cleanup.remove.response",
        payload: {
          requestId: request.requestId,
          scannedAt: outcome.scannedAt,
          results: outcome.results,
          summary: outcome.summary,
          cancelled: outcome.cancelled,
        },
      });
      this.emit(message);
    } catch (error) {
      if (!this.isCurrentRemove(request.requestId, controller)) return;
      if (error instanceof WorkspaceCleanupInvalidSelectionError) {
        this.invalid(request);
      } else if (error instanceof WorkspaceCleanupCancelledError) {
        this.emitCancelledRemove(request);
      } else if (error instanceof WorkspaceCleanupDeniedError) {
        this.deny(request);
      } else {
        this.fail(request, error);
      }
    } finally {
      if (this.remove?.requestId === request.requestId) this.remove = null;
    }
  }

  async handleCancelRequest(raw: WorkspaceCleanupCancelRequest | unknown): Promise<void> {
    if (!this.active()) return;
    const correlation = correlate(raw);
    const targetRequestId = correlateTargetRequestId(raw);
    if (!this.authorizeCancelTarget(targetRequestId, correlation)) return;
    const parsed = WorkspaceCleanupCancelRequestSchema.safeParse(raw);
    if (!parsed.success) {
      this.invalid(correlation);
      return;
    }
    const request = parsed.data;
    if (!this.authorizeCancelTarget(request.targetRequestId, request)) return;
    this.emit(
      WorkspaceCleanupCancelResponseSchema.parse({
        type: "workspace.cleanup.cancel.response",
        payload: {
          requestId: request.requestId,
          targetRequestId: request.targetRequestId,
          cancelled: this.abortCancelTarget(request.targetRequestId),
        },
      }),
    );
  }

  /**
   * A caller may cancel only the operation it is authorized to start. An
   * unknown target requires at least one cleanup grant but never reveals
   * whether another client's request exists.
   */
  private authorizeCancelTarget(targetRequestId: string | null, request: InboundRequest): boolean {
    const targetIsScan = targetRequestId !== null && this.scan?.requestId === targetRequestId;
    const targetIsRemove = targetRequestId !== null && this.remove?.requestId === targetRequestId;
    if (targetIsScan && !this.authorization.canScan()) {
      this.deny(request);
      return false;
    }
    if (targetIsRemove && !this.authorization.canRemove()) {
      this.deny(request);
      return false;
    }
    if (
      !targetIsScan &&
      !targetIsRemove &&
      !this.authorization.canScan() &&
      !this.authorization.canRemove()
    ) {
      this.deny(request);
      return false;
    }
    return true;
  }

  private abortCancelTarget(targetRequestId: string): boolean {
    let cancelled = false;
    if (this.scan?.requestId === targetRequestId) {
      this.scan.controller.abort();
      cancelled = true;
    }
    if (this.remove?.requestId === targetRequestId) {
      this.remove.controller.abort();
      cancelled = true;
    }
    return cancelled;
  }
  private isCurrentScan(requestId: string, controller: AbortController): boolean {
    const scan = this.scan;
    // An aborted request still owns its correlated final response. The service
    // returns the partial/cancelled result; dropping it would leave the client
    // waiting for a reply that already stopped producing effects.
    return this.active() && scan?.requestId === requestId && scan.controller === controller;
  }

  private isCurrentRemove(requestId: string, controller: AbortController): boolean {
    const remove = this.remove;
    return this.active() && remove?.requestId === requestId && remove.controller === controller;
  }

  private emitCancelledScan(request: WorkspaceCleanupScanRequest): void {
    this.emit(
      WorkspaceCleanupScanResponseSchema.parse({
        type: "workspace.cleanup.scan.response",
        payload: {
          requestId: request.requestId,
          status: "partial",
          scannedAt: new Date().toISOString(),
          candidates: [],
          errors: [],
          truncated: false,
          error: errorPayload(WORKSPACE_CLEANUP_ERROR_CODES.CANCELLED, CANCELLED_MESSAGE),
        },
      }),
    );
  }

  private emitCancelledRemove(request: WorkspaceCleanupRemoveRequest): void {
    this.emit(
      WorkspaceCleanupRemoveResponseSchema.parse({
        type: "workspace.cleanup.remove.response",
        payload: {
          requestId: request.requestId,
          scannedAt: new Date().toISOString(),
          results: [],
          summary: { removed: 0, failed: 0, unknown: 0 },
          cancelled: true,
        },
      }),
    );
  }
}

function errorPayload(
  code: WorkspaceCleanupErrorCode,
  message: string,
): { code: WorkspaceCleanupErrorCode; message: string } {
  return { code, message };
}

function boundedString(value: unknown, maxLength: number): string | null {
  return typeof value === "string" && value.length > 0 && value.length <= maxLength ? value : null;
}

/**
 * Bounded correlation for a denial only. This deliberately does not validate
 * the request schema: authorization must be decided before any body parsing.
 */
function correlate(raw: unknown): InboundRequest {
  if (typeof raw === "object" && raw !== null) {
    const value = raw as { type?: unknown; requestId?: unknown };
    return {
      type: boundedString(value.type, 120) ?? "workspace.cleanup.invalid",
      requestId: boundedString(value.requestId, 160) ?? "invalid",
    };
  }
  return { type: "workspace.cleanup.invalid", requestId: "invalid" };
}

function correlateTargetRequestId(raw: unknown): string | null {
  if (typeof raw !== "object" || raw === null) return null;
  return boundedString((raw as { targetRequestId?: unknown }).targetRequestId, 160);
}
