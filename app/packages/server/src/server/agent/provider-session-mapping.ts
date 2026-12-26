import type {
  AgentPersistenceHandle,
  AgentProvider,
  AgentRuntimeInfo,
  AgentSession,
  AgentStreamEvent,
} from "./agent-sdk-types.js";

/**
 * Provider-identity mapping for sessions. A client that delegates to another
 * provider's adapter (for example a gateway provider delegating to Codex) wraps
 * its sessions so every handle, runtime report and stream event carries the
 * provider the user actually selected.
 */

export function mapPersistenceHandle(
  provider: AgentProvider,
  handle: AgentPersistenceHandle | null,
): AgentPersistenceHandle | null {
  if (!handle) {
    return null;
  }

  return {
    ...handle,
    provider,
  };
}

function mapRuntimeInfo(provider: AgentProvider, runtimeInfo: AgentRuntimeInfo): AgentRuntimeInfo {
  return {
    ...runtimeInfo,
    provider,
  };
}

function mapStreamEvent(provider: AgentProvider, event: AgentStreamEvent): AgentStreamEvent {
  return {
    ...event,
    provider,
  };
}

/** Lets host lifecycle owners (startup cleanup) resolve the raw session behind a wrapper. */
export const RAW_SESSION = Symbol.for("lyre.agent.rawSession");

export function wrapSessionProvider(provider: AgentProvider, inner: AgentSession): AgentSession {
  const wrapped: AgentSession = {
    provider,
    get id() {
      return inner.id;
    },
    get capabilities() {
      return inner.capabilities;
    },
    get initialTimeline() {
      return inner.initialTimeline;
    },
    get persistenceUpdatedOnResume() {
      return inner.persistenceUpdatedOnResume;
    },
    get controls() {
      return inner.controls;
    },
    get openOptionsPatch() {
      return inner.openOptionsPatch;
    },
    run: (prompt, options) => inner.run(prompt, options),
    startTurn: (prompt, options) => inner.startTurn(prompt, options),
    get steerActiveTurn() {
      return inner.steerActiveTurn?.bind(inner);
    },
    subscribe: (callback, options) =>
      inner.subscribe(
        (event, delivery) => callback(mapStreamEvent(provider, event), delivery),
        options,
      ),
    async *streamHistory() {
      for await (const event of inner.streamHistory()) {
        yield mapStreamEvent(provider, event);
      }
    },
    isClosed: inner.isClosed?.bind(inner),
    activateAfterRegistration: inner.activateAfterRegistration?.bind(inner),
    getRuntimeInfo: async () => mapRuntimeInfo(provider, await inner.getRuntimeInfo()),
    getUsageReference: inner.getUsageReference?.bind(inner),
    usageSession: inner.usageSession?.bind(inner),
    nativeMcpSession: inner.nativeMcpSession?.bind(inner),
    getAvailableModes: () => inner.getAvailableModes(),
    getCurrentMode: () => inner.getCurrentMode(),
    setMode: (modeId) => inner.setMode(modeId),
    getPendingPermissions: () => inner.getPendingPermissions(),
    respondToPermission: (requestId, response) => inner.respondToPermission(requestId, response),
    describePersistence: () => mapPersistenceHandle(provider, inner.describePersistence()),
    interrupt: () => inner.interrupt(),
    forceInterrupt: inner.forceInterrupt?.bind(inner),
    stopBackgroundWork: inner.stopBackgroundWork?.bind(inner),
    canStopRuntime: inner.canStopRuntime?.bind(inner),
    setGoalMode: inner.setGoalMode?.bind(inner),
    verifyNativeMcpIsolation: inner.verifyNativeMcpIsolation?.bind(inner),
    verifyBotSlackToolProfile: inner.verifyBotSlackToolProfile?.bind(inner),
    close: () => inner.close(),
    hasPendingWakeup: inner.hasPendingWakeup?.bind(inner),
    getIdleRuntimeReleaseSafety: inner.getIdleRuntimeReleaseSafety?.bind(inner),
    getAccountFailoverTurnSafety: inner.getAccountFailoverTurnSafety?.bind(inner),
    listCommands: inner.listCommands?.bind(inner),
    inspectNativeReview: inner.inspectNativeReview?.bind(inner),
    setModel: inner.setModel?.bind(inner),
    setThinkingOption: inner.setThinkingOption?.bind(inner),
    applyOptions: inner.applyOptions?.bind(inner),
    revertConversation: inner.revertConversation?.bind(inner),
    revertFiles: inner.revertFiles?.bind(inner),
    revertBoth: inner.revertBoth?.bind(inner),
    previewRewindFiles: inner.previewRewindFiles?.bind(inner),
    listProviderRewindFiles: inner.listProviderRewindFiles?.bind(inner),
    revertFilesWithProvider: inner.revertFilesWithProvider?.bind(inner),
    invalidateRewindCoverage: inner.invalidateRewindCoverage?.bind(inner),
    completeRewindFiles: inner.completeRewindFiles?.bind(inner),
    tryHandleOutOfBand: inner.tryHandleOutOfBand?.bind(inner),
  };
  return Object.assign(wrapped, { [RAW_SESSION]: inner });
}
