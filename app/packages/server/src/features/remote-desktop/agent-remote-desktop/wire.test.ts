import { describe, expect, it } from "vitest";
import { AgentRemoteDesktopService, type AgentCaller } from "./service.js";
import { handleAgentDesktopRequest } from "./wire.js";

const agent: AgentCaller = { agentId: "a1", ownerLevel: true, hostRun: true, botManaged: false };
const owner = { ownerLevel: true, deviceId: "dev1" };
const viewer = { ownerLevel: false, deviceId: "dev2" };

function makeService(options: { plan?: boolean } = {}) {
  return new AgentRemoteDesktopService({
    nowMs: () => 1_000,
    newId: (() => {
      let n = 0;
      return () => `s${++n}`;
    })(),
    featureAvailable: () => true,
    planAllows: () => options.plan ?? true,
    desktopAccessAllowed: () => true,
    listScreens: () => [{ id: "screen:1", name: "Main" }],
    capture: async () => ({
      status: "image",
      format: "jpeg",
      base64: "QUJD",
      width: 10,
      height: 10,
      capturedAtMs: 1_000,
    }),
    controlEnabled: () => false,
    controlAvailable: () => false,
    sendInput: async () => ({ status: "applied" }),
    audit: () => undefined,
  });
}
const req = (action: "list" | "approve" | "deny" | "stop", sessionId?: string) =>
  ({ type: "stream.desktop.agent.request", requestId: "r1", action, sessionId }) as const;

describe("agent desktop wire handler", () => {
  it("lists a pending request without an image or credential", async () => {
    const svc = makeService();
    const asked = svc.requestSession(agent, { screenId: "screen:1" });
    expect(asked.ok).toBe(true);
    const res = await handleAgentDesktopRequest(svc, owner, req("list"));
    expect(res.payload.sessions).toHaveLength(1);
    expect(res.payload.sessions[0]).toMatchObject({
      state: "pending",
      agentId: "a1",
      screenId: "screen:1",
    });
    expect(res.payload.result).toBeUndefined();
    expect(JSON.stringify(res)).not.toMatch(/image|token|password/i);
  });

  it("an Owner approves, then stops", async () => {
    const svc = makeService();
    svc.requestSession(agent, { screenId: "screen:1" });
    const id = svc.listActive()[0]!.sessionId;
    expect((await handleAgentDesktopRequest(svc, owner, req("approve", id))).payload).toMatchObject(
      {
        result: { ok: true },
        sessions: [{ state: "active" }],
      },
    );
    const stopped = await handleAgentDesktopRequest(svc, owner, req("stop", id));
    expect(stopped.payload.result).toEqual({ ok: true });
    expect(stopped.payload.sessions).toHaveLength(0);
  });

  it("a non-Owner cannot approve, deny or stop", async () => {
    const svc = makeService();
    svc.requestSession(agent, { screenId: "screen:1" });
    const id = svc.listActive()[0]!.sessionId;
    for (const action of ["approve", "deny", "stop"] as const) {
      expect(
        (await handleAgentDesktopRequest(svc, viewer, req(action, id))).payload.result,
      ).toEqual({
        ok: false,
        code: "ARD_NOT_OWNER",
      });
    }
    expect(svc.listActive()[0]!.state).toBe("pending");
  });

  it("an action without a session id, or for an unknown one, is refused with a code", async () => {
    const svc = makeService();
    expect((await handleAgentDesktopRequest(svc, owner, req("approve"))).payload.result).toEqual({
      ok: false,
      code: "ARD_NO_SUCH_SESSION",
    });
    expect(
      (await handleAgentDesktopRequest(svc, owner, req("deny", "nope"))).payload.result,
    ).toMatchObject({ ok: false });
  });

  describe("agent-side actions from a paired computer (cross-host)", () => {
    const peerReq = (action: string, extra: Record<string, unknown> = {}) =>
      ({
        type: "stream.desktop.agent.request",
        requestId: "r1",
        action,
        agentId: "ag1",
        peerServerId: "srv-a",
        ...extra,
      }) as never;

    it("a remote agent requests a session, an Owner here approves it, and it takes a still", async () => {
      const svc = makeService();
      const screens = await handleAgentDesktopRequest(svc, owner, peerReq("agent-screens"));
      expect(screens.payload.result).toMatchObject({ ok: true, screens: [{ id: "screen:1" }] });
      const asked = await handleAgentDesktopRequest(
        svc,
        owner,
        peerReq("agent-request", { screenId: "screen:1" }),
      );
      const sessionId = (asked.payload.result as { session: { sessionId: string } }).session
        .sessionId;
      expect(asked.payload.sessions[0]).toMatchObject({ agentId: "srv-a:ag1", state: "pending" });
      expect(
        (await handleAgentDesktopRequest(svc, owner, peerReq("agent-snapshot", { sessionId })))
          .payload.result,
      ).toMatchObject({ ok: false, code: "ARD_APPROVAL_PENDING" });
      expect(
        (await handleAgentDesktopRequest(svc, owner, req("approve", sessionId))).payload.result,
      ).toEqual({ ok: true });
      expect(
        (await handleAgentDesktopRequest(svc, owner, peerReq("agent-status", { sessionId })))
          .payload.result,
      ).toMatchObject({ ok: true, session: { state: "active" } });
      expect(
        (await handleAgentDesktopRequest(svc, owner, peerReq("agent-end", { sessionId }))).payload
          .result,
      ).toEqual({ ok: true });
    });

    it("needs the calling computer and agent ids, and a non-Owner route is refused", async () => {
      const svc = makeService();
      for (const missing of [{ agentId: undefined }, { peerServerId: undefined }]) {
        expect(
          (await handleAgentDesktopRequest(svc, owner, peerReq("agent-screens", missing))).payload
            .result,
        ).toMatchObject({ ok: false, code: "ARD_CALLER_REFUSED" });
      }
      expect(
        (await handleAgentDesktopRequest(svc, viewer, peerReq("agent-screens"))).payload.result,
      ).toMatchObject({ ok: false, code: "ARD_CALLER_REFUSED" });
    });

    it("a remote agent cannot use a local agent's session or another remote agent's", async () => {
      const svc = makeService();
      svc.requestSession(agent, { screenId: "screen:1" });
      const localId = svc.listActive()[0]!.sessionId;
      svc.decide(owner, localId, "approve");
      expect(
        (
          await handleAgentDesktopRequest(
            svc,
            owner,
            peerReq("agent-snapshot", { sessionId: localId }),
          )
        ).payload.result,
      ).toMatchObject({ ok: false, code: "ARD_WRONG_AGENT" });
      const asked = await handleAgentDesktopRequest(
        svc,
        owner,
        peerReq("agent-request", { screenId: "screen:1" }),
      );
      const remoteId = (asked.payload.result as { session: { sessionId: string } }).session
        .sessionId;
      svc.decide(owner, remoteId, "approve");
      expect(
        (
          await handleAgentDesktopRequest(
            svc,
            owner,
            peerReq("agent-end", { sessionId: remoteId, peerServerId: "srv-b" }),
          )
        ).payload.result,
      ).toMatchObject({ ok: false, code: "ARD_WRONG_AGENT" });
    });

    it("a relayed route on a host without a paid plan is refused, a local route is not", async () => {
      const free = makeService({ plan: false });
      const remote = { ...owner, remote: true };
      expect(
        (
          await handleAgentDesktopRequest(
            free,
            remote,
            peerReq("agent-request", { screenId: "screen:1" }),
          )
        ).payload.result,
      ).toMatchObject({ ok: false, code: "ARD_PLAN_REQUIRED" });
      expect(
        (
          await handleAgentDesktopRequest(
            free,
            owner,
            peerReq("agent-request", { screenId: "screen:1" }),
          )
        ).payload.result,
      ).toMatchObject({ ok: true });
    });
  });
});
