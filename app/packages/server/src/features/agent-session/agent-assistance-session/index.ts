import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import type {
  SemanticSearchSessionAccess,
  SemanticSearchToolPort,
} from "../../retrieval/semantic-search/index.js";

type SemanticRequest = Extract<
  SessionInboundMessage,
  { type: "workspace.semantic_search.request" }
>;
type RefinementRequest = Extract<SessionInboundMessage, { type: "composer.refine.request" }>;
export interface AgentAssistanceSessionDependencies {
  semantic?: SemanticSearchToolPort;
  authorizeSemantic(request: SemanticRequest): Promise<SemanticSearchSessionAccess | null>;
  canConfigure(): boolean;
  emit(message: SessionOutboundMessage): void;
}

/** Indexing, source access and generation retain their existing feature owners. */
export function createAgentAssistanceSession(deps: AgentAssistanceSessionDependencies) {
  const lifetime = new AbortController();
  // Weak keys retain no replies after their requesting transport drops them.
  // Async admission validates sources; the actual send synchronously consumes
  // original scope authority, closing the continuation/microtask boundary.
  const semanticReplies = new WeakMap<
    SessionOutboundMessage,
    { validate(): Promise<void>; current(): boolean; stage: "pending" | "validating" | "admitted" }
  >();
  async function handleSemantic(msg: SemanticRequest, signal: AbortSignal): Promise<void> {
    try {
      if (!deps.semantic || signal.aborted) throw new Error("SEMANTIC_SEARCH_UNAVAILABLE");
      const mutation = ["configure", "index", "disable", "cancel"].includes(msg.input.action);
      if (mutation && !deps.canConfigure()) throw new Error("SEMANTIC_SEARCH_DENIED");
      const access = await deps.authorizeSemantic(msg);
      if (!access || !(await access.authorize())) throw new Error("SEMANTIC_SEARCH_DENIED");
      const result = await deps.semantic.service.execute(access, msg.input, signal);
      if (signal.aborted || !(await access.authorize()) || (mutation && !deps.canConfigure()))
        throw new Error("SEMANTIC_SEARCH_DENIED");
      const response: SessionOutboundMessage = {
        type: "workspace.semantic_search.response",
        payload: {
          requestId: msg.requestId,
          agentId: msg.agentId,
          workspaceId: msg.workspaceId,
          cwd: msg.cwd,
          result,
        },
      };
      const service = deps.semantic.service;
      semanticReplies.set(response, {
        stage: "pending",
        validate: () => service.assertResponseCurrent(access, result, signal),
        current: () =>
          !signal.aborted &&
          typeof access.current === "function" &&
          access.current() &&
          (!mutation || deps.canConfigure()),
      });
      deps.emit(response);
    } catch (error) {
      const code =
        error instanceof Error && /^SEMANTIC_SEARCH_[A-Z_]+$/.test(error.message)
          ? error.message
          : "SEMANTIC_SEARCH_UNAVAILABLE";
      if (!signal.aborted)
        deps.emit({
          type: "rpc_error",
          payload: { requestId: msg.requestId, requestType: msg.type, code, error: code },
        });
    }
  }
  // COMPAT(retired-panels): prompt refinement is retired (ADR-0159). Older clients still
  // send composer.refine.request; answer with a typed error. Remove after 2027-05-20.
  function handleRetiredRefinement(msg: RefinementRequest, signal: AbortSignal): void {
    if (signal.aborted) return;
    deps.emit({
      type: "composer.refine.response",
      payload: {
        requestId: msg.requestId,
        workspaceId: msg.input.workspaceId,
        text: null,
        error: "PROMPT_REFINEMENT_RETIRED",
      },
    });
  }
  async function handle(msg: SessionInboundMessage, requestSignal?: AbortSignal): Promise<void> {
    const signal = requestSignal
      ? AbortSignal.any([requestSignal, lifetime.signal])
      : lifetime.signal;
    if (msg.type === "composer.refine.cancel") {
      // Nothing runs, so there is nothing to cancel.
    } else if (msg.type === "workspace.semantic_search.request") {
      await handleSemantic(msg, signal);
    } else if (msg.type === "composer.refine.request") {
      handleRetiredRefinement(msg, signal);
    }
  }
  return {
    handle,
    async authorizeSemanticReply(message: SessionOutboundMessage): Promise<boolean> {
      if (message.type !== "workspace.semantic_search.response") return false;
      const guard = semanticReplies.get(message);
      if (!guard || guard.stage !== "pending" || lifetime.signal.aborted) return false;
      guard.stage = "validating";
      try {
        await guard.validate();
        if (lifetime.signal.aborted) {
          semanticReplies.delete(message);
          return false;
        }
        guard.stage = "admitted";
        return true;
      } catch {
        semanticReplies.delete(message);
        return false;
      }
    },
    consumeSemanticReply(message: SessionOutboundMessage): boolean {
      if (message.type !== "workspace.semantic_search.response") return false;
      const guard = semanticReplies.get(message);
      semanticReplies.delete(message);
      try {
        return !lifetime.signal.aborted && guard?.stage === "admitted" && guard.current();
      } catch {
        return false;
      }
    },
    dispose: () => lifetime.abort(),
  };
}
