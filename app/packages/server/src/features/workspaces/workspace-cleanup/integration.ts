import type { Logger } from "pino";
import type { WorkspaceCleanupOutboundMessage } from "@getpaseo/protocol/workspace-cleanup";
import { WorkspaceCleanupService } from "./service.js";
import {
  WorkspaceCleanupSession,
  type WorkspaceCleanupRpcError,
  type WorkspaceCleanupSessionAuthorization,
} from "./session.js";
import type { WorkspaceCleanupArchivePort, WorkspaceCleanupScanDependencies } from "./types.js";

export interface WorkspaceCleanupFeatureOptions {
  dependencies: WorkspaceCleanupScanDependencies;
  archive: WorkspaceCleanupArchivePort;
  logger: Logger;
  authorization: WorkspaceCleanupSessionAuthorization;
  emit(message: WorkspaceCleanupOutboundMessage | WorkspaceCleanupRpcError): void;
  /** False after session cleanup; no scan/remove message is emitted afterwards. */
  isActive?(): boolean;
  now?(): number;
}

export interface WorkspaceCleanupFeature {
  service: WorkspaceCleanupService;
  session: WorkspaceCleanupSession;
}

/**
 * Production composition for one client session.
 *
 * The host supplies the scan dependencies and the archive port. This factory
 * creates no registrations: `INTEGRATION.md` lists the exact protocol/session/
 * capability/client/panel wiring the shared owners need to add.
 */
export function createWorkspaceCleanupFeature(
  options: WorkspaceCleanupFeatureOptions,
): WorkspaceCleanupFeature {
  const service = new WorkspaceCleanupService({
    dependencies: options.dependencies,
    archive: options.archive,
    logger: options.logger,
    authorization: options.authorization,
    ...(options.now ? { now: options.now } : {}),
  });
  const session = new WorkspaceCleanupSession({
    host: {
      emit: options.emit,
      ...(options.isActive ? { isActive: options.isActive } : {}),
    },
    logger: options.logger,
    authorization: options.authorization,
    service,
  });
  return { service, session };
}
