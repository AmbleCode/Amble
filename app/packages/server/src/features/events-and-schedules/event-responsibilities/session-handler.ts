import type { SessionInboundMessage, SessionOutboundMessage } from "@getpaseo/protocol/messages";
import {
  EventResponsibilityHostSession,
  type EventResponsibilityHostSessionOptions,
} from "./host-session.js";
import { ResponsibilityError } from "./service.js";
import { WorkflowError } from "../event-workflows/index.js";

export function isEventResponsibilityRequest(message: SessionInboundMessage): message is Extract<
  SessionInboundMessage,
  {
    type:
      | "workspace.event.responsibility.snapshot.request"
      | "workspace.event.responsibility.enable.request"
      | "workspace.event.responsibility.claim.request";
  }
> {
  return (
    message.type === "workspace.event.responsibility.snapshot.request" ||
    message.type === "workspace.event.responsibility.enable.request" ||
    message.type === "workspace.event.responsibility.claim.request"
  );
}

function matchesReply(
  message: SessionOutboundMessage,
  request: Extract<
    SessionInboundMessage,
    {
      type:
        | "workspace.event.responsibility.snapshot.request"
        | "workspace.event.responsibility.enable.request"
        | "workspace.event.responsibility.claim.request";
    }
  >,
): boolean {
  if (message.type === "rpc_error")
    return (
      message.payload.requestId === request.requestId &&
      message.payload.requestType === request.type
    );
  if (
    message.type !== "workspace.event.responsibility.snapshot.response" &&
    message.type !== "workspace.event.responsibility.enable.response" &&
    message.type !== "workspace.event.responsibility.claim.response"
  )
    return false;
  if (
    message.type !== request.type.replace(".request", ".response") ||
    message.payload.requestId !== request.requestId
  )
    return false;
  if ("snapshot" in message.payload) {
    const scope = message.payload.snapshot.scope;
    return (
      scope.projectId === request.scope.projectId &&
      scope.workspaceId === request.scope.workspaceId &&
      scope.scriptName === request.scope.scriptName
    );
  }
  return message.payload.claim.workspaceId === request.scope.workspaceId;
}

export function createEventResponsibilitySessionHandler(
  options: EventResponsibilityHostSessionOptions & {
    emit(message: SessionOutboundMessage): void;
    disposeConfiguration(): void;
  },
) {
  const host = new EventResponsibilityHostSession(options);
  let disposed = false;
  return {
    async handle(message: SessionInboundMessage, signal?: AbortSignal) {
      if (!isEventResponsibilityRequest(message)) return;
      try {
        if (disposed || signal?.aborted || !options.currentGrant(message.scope))
          throw new ResponsibilityError("denied");
        let reply: SessionOutboundMessage;
        if (message.type === "workspace.event.responsibility.claim.request")
          reply = {
            type: "workspace.event.responsibility.claim.response",
            payload: {
              requestId: message.requestId,
              claim: await host.claim(message.scope, message.proposalId),
            },
          };
        else {
          let snapshot;
          if (message.type === "workspace.event.responsibility.enable.request") {
            if (message.workflow)
              snapshot = await host.configureWorkflow(message.scope, message.workflow);
            else
              snapshot = await host.setEnabled(
                message.scope,
                message.enabled,
                message.includeWorkflow === true,
              );
          } else snapshot = await host.snapshot(message.scope, message.includeWorkflow === true);
          reply = {
            type:
              message.type === "workspace.event.responsibility.enable.request"
                ? "workspace.event.responsibility.enable.response"
                : "workspace.event.responsibility.snapshot.response",
            payload: { requestId: message.requestId, snapshot },
          };
        }
        if (disposed || signal?.aborted || !options.currentGrant(message.scope))
          throw new ResponsibilityError("denied");
        options.emit(reply);
      } catch (error) {
        const code =
          error instanceof ResponsibilityError || error instanceof WorkflowError
            ? error.message
            : "event_responsibility_unavailable";
        options.emit({
          type: "rpc_error",
          payload: { requestId: message.requestId, requestType: message.type, code, error: code },
        });
      }
    },
    async authorizeProjection(message: SessionOutboundMessage, request: SessionInboundMessage) {
      if (!isEventResponsibilityRequest(request) || disposed || !matchesReply(message, request))
        return null;
      if (message.type === "rpc_error") return message;
      if (!options.currentGrant(request.scope)) return null;
      try {
        await host.snapshot(
          request.scope,
          request.includeWorkflow === true ||
            (request.type === "workspace.event.responsibility.enable.request" &&
              Boolean(request.workflow)),
        );
      } catch {
        return null;
      }
      return !disposed && options.currentGrant(request.scope) ? message : null;
    },
    dispose() {
      disposed = true;
      host.dispose();
      options.disposeConfiguration();
    },
  };
}
