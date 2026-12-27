import { expect, test, vi } from "vitest";
import { Session } from "./session.js";

function sessionDrivenSince(agoMs: number | null) {
  const handleRequest = vi.fn(async () => undefined);
  const emitForSource = vi.fn();
  const session = Object.assign(Object.create(Session.prototype) as Session, {
    computerUse: { isAmbleUnderControl: (windowMs: number) => agoMs !== null && agoMs < windowMs },
    handleRequest,
    emitForSource,
  });
  const send = (message: object) =>
    session["handleAdmittedRequest"](message as Parameters<Session["handleMessage"]>[0]);
  return { send, handleRequest, emitForSource };
}

const allow = {
  type: "agent_permission_response",
  agentId: "a1",
  requestId: "r1",
  response: { behavior: "allow" },
};
const bypass = { type: "set_agent_mode_request", agentId: "a1", modeId: "bypass", requestId: "r2" };

test("an approval answer and a mode change are refused right after agent input", async () => {
  const ctx = sessionDrivenSince(100);
  await ctx.send(allow);
  await ctx.send(bypass);
  expect(ctx.handleRequest).not.toHaveBeenCalled();
  expect(ctx.emitForSource).toHaveBeenLastCalledWith(
    {
      type: "rpc_error",
      payload: {
        requestId: "r2",
        requestType: "set_agent_mode_request",
        code: "COMPUTER_USE_AMBLE_CONTROL_ACTIVE",
        error: "COMPUTER_USE_AMBLE_CONTROL_ACTIVE",
      },
    },
    undefined,
  );
});

test("a decline still goes through, and everything does once the input is old", async () => {
  const recent = sessionDrivenSince(100);
  await recent.send({ ...allow, response: { behavior: "deny" } });
  expect(recent.handleRequest).toHaveBeenCalledTimes(1);

  const settled = sessionDrivenSince(5_000);
  await settled.send(allow);
  await settled.send(bypass);
  expect(settled.handleRequest).toHaveBeenCalledTimes(1);

  const old = sessionDrivenSince(null);
  await old.send(allow);
  await old.send(bypass);
  expect(old.handleRequest).toHaveBeenCalledTimes(2);
});
