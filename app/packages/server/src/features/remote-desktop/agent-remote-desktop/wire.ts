import type {
  StreamDesktopAgentRequest,
  StreamDesktopAgentResponse,
} from "@getpaseo/protocol/whole-desktop";
import type {
  AgentCaller,
  AgentRemoteDesktopFailure,
  AgentRemoteDesktopService,
  DecidingPrincipal,
} from "./service.js";

type Result = NonNullable<StreamDesktopAgentResponse["payload"]["result"]>;

const failed = (failure: AgentRemoteDesktopFailure): Result => ({
  ok: false,
  code: failure.code,
  ...(failure.retryAfterMs !== undefined ? { retryAfterMs: failure.retryAfterMs } : {}),
  ...(failure.reason ? { reason: failure.reason } : {}),
});

/**
 * Answers `stream.desktop.agent.request` for one Owner connection (ADR-0158). Pure over the service so the dispatcher
 * in the session carries only a call.
 *
 * - `list`: the rows a client shows a note for. No image data.
 * - `approve` / `deny` / `stop`: a person on an Owner connection; the service checks Owner authority again.
 * - `agent-*`: an agent on a paired computer, acting through that computer's Owner route (cross-host). The calling
 *   computer has proved the agent (Owner-level, not Bots-managed); this host names it `peer:agentId` so it can never
 *   collide with or reach a local agent\'s session, and the session still needs a person\'s approval here.
 */
export async function handleAgentDesktopRequest(
  service: AgentRemoteDesktopService,
  principal: DecidingPrincipal,
  message: StreamDesktopAgentRequest,
): Promise<StreamDesktopAgentResponse> {
  let result: Result | undefined;
  const action = message.action;
  if (action === "approve" || action === "deny" || action === "stop") {
    if (!message.sessionId) {
      result = { ok: false, code: "ARD_NO_SUCH_SESSION" };
    } else {
      const outcome =
        action === "stop"
          ? service.endByOwner(principal, message.sessionId)
          : service.decide(principal, message.sessionId, action);
      result = outcome.ok ? { ok: true } : failed(outcome);
    }
  } else if (action !== "list") {
    result = await handleAgentSide(service, principal, message);
  }
  return {
    type: "stream.desktop.agent.response",
    payload: {
      requestId: message.requestId,
      sessions: service.listActive().slice(0, 50),
      ...(result ? { result } : {}),
    },
  };
}

async function handleAgentSide(
  service: AgentRemoteDesktopService,
  principal: DecidingPrincipal,
  message: StreamDesktopAgentRequest,
): Promise<Result> {
  if (!message.agentId || !message.peerServerId)
    return failed({ ok: false, code: "ARD_CALLER_REFUSED" });
  const caller: AgentCaller = {
    agentId: `${message.peerServerId}:${message.agentId}`,
    ownerLevel: principal.ownerLevel,
    hostRun: true,
    botManaged: false,
    ...(principal.remote ? { remote: true } : {}),
  };
  const sessionId = message.sessionId;
  switch (message.action) {
    case "agent-screens": {
      const out = service.screens(caller);
      return out.ok ? { ok: true, screens: out.screens } : failed(out);
    }
    case "agent-request": {
      if (!message.screenId) return failed({ ok: false, code: "ARD_UNKNOWN_SCREEN" });
      const out = service.requestSession(caller, { screenId: message.screenId });
      return out.ok
        ? {
            ok: true,
            session: { sessionId: out.sessionId, state: out.state, expiresAtMs: out.expiresAtMs },
          }
        : failed(out);
    }
    case "agent-status": {
      if (!sessionId) return failed({ ok: false, code: "ARD_NO_SUCH_SESSION" });
      const out = service.status(caller, sessionId);
      return out.ok
        ? {
            ok: true,
            session: {
              sessionId,
              state: out.state,
              screenId: out.screenId,
              expiresAtMs: out.expiresAtMs,
            },
          }
        : failed(out);
    }
    case "agent-snapshot": {
      if (!sessionId) return failed({ ok: false, code: "ARD_NO_SUCH_SESSION" });
      const out = await service.snapshot(caller, sessionId, {
        ...(message.maxWidth ? { maxWidth: message.maxWidth } : {}),
        ...(message.maxHeight ? { maxHeight: message.maxHeight } : {}),
      });
      return out.ok
        ? {
            ok: true,
            image: {
              base64: out.image.base64,
              width: out.image.width,
              height: out.image.height,
              capturedAtMs: out.capturedAtMs,
              notice: out.notice,
            },
          }
        : failed(out);
    }
    case "agent-end": {
      if (!sessionId) return failed({ ok: false, code: "ARD_NO_SUCH_SESSION" });
      const out = service.endByAgent(caller, sessionId);
      return out.ok ? { ok: true } : failed(out);
    }
    default:
      return failed({ ok: false, code: "ARD_CALLER_REFUSED" });
  }
}
