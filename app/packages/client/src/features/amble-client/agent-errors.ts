// Amble-owned client errors shared by the daemon client base classes.

/** Client-owned proof that this exact submission failed before dispatch. */
export class AgentMessageRejectedError extends Error {
  constructor(
    readonly agentId: string,
    readonly messageId: string,
    readonly phase: "before-dispatch",
    message: string,
  ) {
    super(message);
    this.name = "AgentMessageRejectedError";
  }
}

/** A rejected `continueAgentOnProvider`; `code` is an AGENT_PROVIDER_CONTINUATION_* diagnostic when the host sent one. */
export class AgentProviderContinuationError extends Error {
  constructor(
    message: string,
    readonly code?: string,
  ) {
    super(message);
    this.name = "AgentProviderContinuationError";
  }
}
