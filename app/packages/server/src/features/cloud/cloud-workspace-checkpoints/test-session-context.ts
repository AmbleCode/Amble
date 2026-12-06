import type { Session } from "../../../server/session.js";

/**
 * Object.create(Session.prototype) skips Session's field initializers, so tests that build a
 * session that way call this to get the checkpoint context Session would have built.
 */
interface LiveSession {
  delivery: { requestSignal: unknown };
  cloudCheckpoints: unknown;
  allowsCloudCheckpoints: () => boolean;
  allowsOwnerAccountTransfer: () => boolean;
  workspaceRegistry: unknown;
  projectRegistry: unknown;
  harnessLifetime: { signal: unknown };
  isRemote?: boolean;
  principalId?: string;
  isCleanedUp: boolean;
  emit: (message: unknown) => void;
  cloudCheckpointContext?: unknown;
}

export function mirrorCheckpointContext(session: Session): void {
  const live = session as unknown as LiveSession;
  live.cloudCheckpointContext = {
    requestSignal: () => live.delivery.requestSignal,
    port: () => live.cloudCheckpoints,
    allowsCheckpoints: () => live.allowsCloudCheckpoints(),
    allowsOwner: () => live.allowsOwnerAccountTransfer(),
    workspaceRegistry: () => live.workspaceRegistry,
    projectRegistry: () => live.projectRegistry,
    harnessSignal: () => live.harnessLifetime.signal,
    principalId: () => (live.isRemote && live.principalId ? live.principalId : "local-owner"),
    isCleanedUp: () => live.isCleanedUp,
    emit: (message: unknown) => live.emit(message),
  };
}
