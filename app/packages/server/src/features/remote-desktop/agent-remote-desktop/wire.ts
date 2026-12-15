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
  if (action === "list" && message.showsControl && principal.ownerLevel) {
    service.control?.watched();
  }
  if (PERSON_CONTROL_ACTIONS.has(action)) {
    result = await handlePersonControl(service, principal, message);
  } else if (action === "approve" || action === "deny" || action === "stop") {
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
      sessions: service
        .listActive()
        .slice(0, 50)
        .map((row) => {
          const control = service.control?.row(row.sessionId);
          return control ? Object.assign({}, row, { control }) : row;
        }),
      ...(result ? { result } : {}),
    },
  };
}

const PERSON_CONTROL_ACTIONS: ReadonlySet<string> = new Set([
  "approve-control",
  "deny-control",
  "take-over",
  "pause",
  "hand-back",
]);

/** Approve, deny, Take over, Pause and Hand back: a person on an Owner connection (ADR-0165). */
async function handlePersonControl(
  service: AgentRemoteDesktopService,
  principal: DecidingPrincipal,
  message: StreamDesktopAgentRequest,
): Promise<Result> {
  const control = service.control;
  if (!control) return failed({ ok: false, code: "ARD_NOT_AVAILABLE" });
  const sessionId = message.sessionId;
  if (!sessionId) return failed({ ok: false, code: "ARD_NO_SUCH_SESSION" });
  let outcome;
  if (message.action === "approve-control") {
    outcome = await control.decide(principal, sessionId, "approve");
  } else if (message.action === "deny-control") {
    outcome = await control.decide(principal, sessionId, "deny");
  } else {
    let holder: "agent" | "human" | "paused" = "agent";
    if (message.action === "take-over") holder = "human";
    else if (message.action === "pause") holder = "paused";
    outcome = await control.setHolder(principal, sessionId, holder);
  }
  return outcome.ok ? { ok: true } : failed(outcome);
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
    default:
      if (!SESSION_ACTIONS.has(message.action))
        return failed({ ok: false, code: "ARD_CALLER_REFUSED" });
      if (CONTROL_ACTIONS.has(message.action)) return handleAgentControl(service, caller, message);
      if (!sessionId) return failed({ ok: false, code: "ARD_NO_SUCH_SESSION" });
      return handleAgentView(service, caller, sessionId, message);
  }
}

const CONTROL_ACTIONS: ReadonlySet<string> = new Set([
  "agent-control-request",
  "agent-control-release",
  "agent-input",
]);

const SESSION_ACTIONS: ReadonlySet<string> = new Set([
  "agent-status",
  "agent-snapshot",
  "agent-end",
  ...CONTROL_ACTIONS,
]);

/** Status, snapshot and end of an agent's own viewing session. */
async function handleAgentView(
  service: AgentRemoteDesktopService,
  caller: AgentCaller,
  sessionId: string,
  message: StreamDesktopAgentRequest,
): Promise<Result> {
  if (message.action === "agent-status") {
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
  if (message.action === "agent-end") {
    const out = service.endByAgent(caller, sessionId);
    return out.ok ? { ok: true } : failed(out);
  }
  const size = {
    ...(message.maxWidth ? { maxWidth: message.maxWidth } : {}),
    ...(message.maxHeight ? { maxHeight: message.maxHeight } : {}),
  };
  const out: Awaited<ReturnType<NonNullable<typeof service.control>["snapshot"]>> = service.control
    ? await service.control.snapshot(caller, sessionId, size)
    : await service.snapshot(caller, sessionId, size);
  return out.ok
    ? {
        ok: true,
        image: {
          base64: out.image.base64,
          width: out.image.width,
          height: out.image.height,
          capturedAtMs: out.capturedAtMs,
          notice: out.notice,
          ...(out.frameId ? { frameId: out.frameId } : {}),
        },
      }
    : failed(out);
}

/** Asking for, giving up and using control of the screen. */
async function handleAgentControl(
  service: AgentRemoteDesktopService,
  caller: AgentCaller,
  message: StreamDesktopAgentRequest,
): Promise<Result> {
  const control = service.control;
  if (!control) return failed({ ok: false, code: "ARD_NOT_AVAILABLE" });
  const sessionId = message.sessionId;
  if (!sessionId) return failed({ ok: false, code: "ARD_NO_SUCH_SESSION" });
  if (message.action === "agent-control-request") {
    const out = control.request(caller, sessionId);
    return out.ok
      ? { ok: true, session: { sessionId, state: out.state, expiresAtMs: out.expiresAtMs } }
      : failed(out);
  }
  if (message.action === "agent-control-release") {
    const out = control.release(caller, sessionId);
    return out.ok ? { ok: true } : failed(out);
  }
  if (!message.frameId || !message.input) return failed({ ok: false, code: "ARD_FRAME_STALE" });
  const out = await control.input(caller, sessionId, message.frameId, message.input);
  return out.ok ? { ok: true } : failed(out);
}
