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
 *   collide with or reach a local agent's session, and this host's own switch and approval rules apply.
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
    case "agent-request":
      return agentRequest(service, caller, message.screenId);
    case "agent-status":
      return agentStatus(service, caller, sessionId);
    case "agent-input":
      return agentInput(service, caller, sessionId, message.input);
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

const controlFlag = (control: boolean | undefined) => (control ? { control: true } : {});

function agentRequest(
  service: AgentRemoteDesktopService,
  caller: AgentCaller,
  screenId: string | undefined,
): Result {
  if (!screenId) return failed({ ok: false, code: "ARD_UNKNOWN_SCREEN" });
  const out = service.requestSession(caller, { screenId });
  if (!out.ok) return failed(out);
  const { sessionId, state, expiresAtMs, control } = out;
  return { ok: true, session: { sessionId, state, expiresAtMs, ...controlFlag(control) } };
}

function agentStatus(
  service: AgentRemoteDesktopService,
  caller: AgentCaller,
  sessionId: string | undefined,
): Result {
  if (!sessionId) return failed({ ok: false, code: "ARD_NO_SUCH_SESSION" });
  const out = service.status(caller, sessionId);
  if (!out.ok) return failed(out);
  const { state, screenId, expiresAtMs, control } = out;
  return {
    ok: true,
    session: { sessionId, state, screenId, expiresAtMs, ...controlFlag(control) },
  };
}

async function agentInput(
  service: AgentRemoteDesktopService,
  caller: AgentCaller,
  sessionId: string | undefined,
  input: StreamDesktopAgentRequest["input"],
): Promise<Result> {
  if (!sessionId) return failed({ ok: false, code: "ARD_NO_SUCH_SESSION" });
  if (!input) return failed({ ok: false, code: "ARD_INPUT_INVALID" });
  const out = await service.input(caller, sessionId, input);
  return out.ok ? { ok: true } : failed(out);
}
