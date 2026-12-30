// Modified by Amble Contributors. See app/MODIFICATIONS.md.
import type pino from "pino";
import type { SessionInboundMessage, SessionOutboundMessage } from "../../messages.js";
import {
  daemonSelfUpdater,
  DaemonSelfUpdateInProgressError,
  type DaemonSelfUpdatePhase,
  type DaemonSelfUpdater,
} from "./daemon-self-updater.js";
import { getErrorMessage } from "@getpaseo/protocol/error-utils";
import {
  idleUpdateQueue,
  mustWaitForAgents,
  waitForIdleAgents,
  type IdleUpdateQueue,
  type UpdateWhenIdleHost,
  type UpdateWhenIdleTiming,
} from "../../../features/host-presence/update-when-idle/index.js";

export const UPDATE_QUEUED_MESSAGE =
  "The host is waiting for its agents to finish and will then install the update.";

type DaemonUpdateRequest = Extract<SessionInboundMessage, { type: "daemon.update.request" }>;

const DAEMON_SELF_UPDATE_MESSAGE_TYPES: ReadonlySet<SessionInboundMessage["type"]> = new Set([
  "daemon.update.request",
]);

interface DaemonSelfUpdateRestartIntent {
  type: "restart";
  clientId: string;
  requestId: string;
  reason: string;
  keepTerminals: boolean;
}

export interface DaemonSelfUpdateSessionControllerOptions {
  clientId: string;
  daemonVersion: string | null;
  desktopManaged?: boolean;
  emit: (msg: SessionOutboundMessage) => void;
  emitLifecycleIntent: (intent: DaemonSelfUpdateRestartIntent) => void;
  sessionLogger: pino.Logger;
  updater?: Pick<DaemonSelfUpdater, "update">;
  updateWhenIdle?: UpdateWhenIdleHost;
  idleQueue?: IdleUpdateQueue;
  idleTiming?: UpdateWhenIdleTiming;
}

function isDaemonSelfUpdateMessage(msg: SessionInboundMessage): msg is DaemonUpdateRequest {
  return DAEMON_SELF_UPDATE_MESSAGE_TYPES.has(msg.type);
}

export class DaemonSelfUpdateSessionController {
  private readonly clientId: string;
  private readonly daemonVersion: string | null;
  private readonly desktopManaged: boolean;
  private readonly emit: (msg: SessionOutboundMessage) => void;
  private readonly emitLifecycleIntent: (intent: DaemonSelfUpdateRestartIntent) => void;
  private readonly sessionLogger: pino.Logger;
  private readonly updater: Pick<DaemonSelfUpdater, "update">;
  private readonly updateWhenIdle: UpdateWhenIdleHost | undefined;
  private readonly idleQueue: IdleUpdateQueue;
  private readonly idleTiming: UpdateWhenIdleTiming | undefined;

  constructor(options: DaemonSelfUpdateSessionControllerOptions) {
    this.clientId = options.clientId;
    this.daemonVersion = options.daemonVersion;
    this.desktopManaged = options.desktopManaged === true;
    this.emit = options.emit;
    this.emitLifecycleIntent = options.emitLifecycleIntent;
    this.sessionLogger = options.sessionLogger;
    this.updater = options.updater ?? daemonSelfUpdater;
    this.updateWhenIdle = options.updateWhenIdle;
    this.idleQueue = options.idleQueue ?? idleUpdateQueue;
    this.idleTiming = options.idleTiming;
  }

  dispatch(msg: SessionInboundMessage): Promise<void> | undefined {
    if (!isDaemonSelfUpdateMessage(msg)) {
      return undefined;
    }
    return this.handleDaemonUpdateRequest(msg);
  }

  private async handleDaemonUpdateRequest(msg: DaemonUpdateRequest): Promise<void> {
    const host = this.updateWhenIdle;
    if (host && (mustWaitForAgents(host) || (host.enabled() && this.idleQueue.isWaiting))) {
      this.emitResponse({
        requestId: msg.requestId,
        success: false,
        error: UPDATE_QUEUED_MESSAGE,
        previousVersion: this.daemonVersion,
        newVersion: null,
        queued: true,
      });
      // The request is answered now; the update outlives this client's connection.
      void this.idleQueue
        .schedule(host, () => this.runUpdate(msg), this.idleTiming)
        .catch((error) => this.sessionLogger.error({ err: error }, "Queued daemon update failed"));
      return;
    }
    await this.runUpdate(msg);
  }

  private async runUpdate(msg: DaemonUpdateRequest): Promise<void> {
    const previousVersion = this.daemonVersion;

    try {
      const result = await this.updater.update({
        daemonVersion: previousVersion,
        desktopManaged: this.desktopManaged,
        onProgress: (phase) => this.emitProgress(msg.requestId, phase),
        logger: this.sessionLogger,
      });

      this.emitResponse({
        requestId: msg.requestId,
        success: result.success,
        error: result.error,
        previousVersion,
        newVersion: result.newVersion,
      });
      // Amble Desktop installs and relaunches the whole app, so the daemon must not restart itself.
      if (!result.success || result.restartHandledByDesktop) {
        if (!result.success) {
          this.sessionLogger.warn({ error: result.error }, "Daemon update did not install");
        }
        return;
      }

      // Agents may have started while the package installed. Wait for them too; switching the
      // setting off restarts straight away.
      if (mustWaitForAgents(this.updateWhenIdle)) {
        await waitForIdleAgents(this.updateWhenIdle, this.idleTiming);
      }

      this.emitLifecycleIntent({
        type: "restart",
        clientId: this.clientId,
        requestId: msg.requestId,
        reason: "daemon_update",
        // A self-update restart keeps terminals: the worker outlives the daemon.
        keepTerminals: true,
      });
    } catch (error) {
      if (error instanceof DaemonSelfUpdateInProgressError) {
        this.emit({
          type: "rpc_error",
          payload: {
            requestId: msg.requestId,
            requestType: "daemon.update.request",
            error: error.message,
            code: "already_updating",
          },
        });
        return;
      }
      this.sessionLogger.error({ err: error }, "Daemon update failed with exception");
      this.emitResponse({
        requestId: msg.requestId,
        success: false,
        error: getErrorMessage(error),
        previousVersion,
        newVersion: null,
      });
    }
  }

  private emitProgress(requestId: string, phase: DaemonSelfUpdatePhase): void {
    this.emit({
      type: "daemon.update.progress",
      payload: {
        requestId,
        phase,
      },
    });
  }

  private emitResponse(payload: {
    requestId: string;
    success: boolean;
    error: string | null;
    previousVersion: string | null;
    newVersion: string | null;
    queued?: boolean;
  }): void {
    this.emit({
      type: "daemon.update.response",
      payload,
    });
  }
}
