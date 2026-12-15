import { describe, expect, it } from "vitest";
import { AgentRemoteDesktopService, UNTRUSTED_SCREEN_NOTICE, type AgentCaller } from "./service.js";
import { handleAgentDesktopRequest } from "./wire.js";
import {
  AGENT_REMOTE_DESKTOP_TOOL_NAMES,
  createAgentRemoteDesktopToolBindings,
  type AgentRemoteDesktopToolBinding,
} from "./tools.js";

const OWNER_AGENT: AgentCaller = {
  agentId: "a1",
  ownerLevel: true,
  hostRun: true,
  botManaged: false,
};
const owner = { ownerLevel: true, deviceId: "dev1" };

function setup(
  resolve: (id: string) => Promise<AgentCaller | null> = async () => OWNER_AGENT,
  callerAgentId: string | null = "a1",
) {
  let now = 1_000;
  let n = 0;
  const service = new AgentRemoteDesktopService({
    nowMs: () => now,
    newId: () => `s${++n}`,
    featureAvailable: () => true,
    planAllows: () => true,
    desktopAccessAllowed: () => true,
    listScreens: () => [{ id: "screen:1", name: "Main" }],
    capture: async () => ({
      status: "image",
      format: "jpeg",
      base64: "QUJD",
      width: 800,
      height: 600,
      capturedAtMs: 1_000,
    }),
    audit: () => undefined,
  });
  const bindings = createAgentRemoteDesktopToolBindings({
    service,
    callerAgentId: callerAgentId ?? undefined,
    resolveCaller: resolve,
  });
  const tool = (name: string): AgentRemoteDesktopToolBinding =>
    bindings.find((b) => b.name === name)!;
  const call = (name: string, input: unknown = {}) => tool(name).handler(input, {});
  return { service, call, bindings, advance: (ms: number) => (now += ms) };
}

describe("agent remote desktop tools", () => {
  it("registers the five view tools first; input tools only come with the control policy", () => {
    const { bindings } = setup();
    const names = bindings.map((b) => b.name);
    expect(names).toEqual([...AGENT_REMOTE_DESKTOP_TOOL_NAMES]);
    expect(names.slice(0, 5).join(" ")).not.toMatch(/click|type|key|scroll|pointer/);
    expect(names.slice(5)).toEqual([
      "remote_desktop_request_control",
      "remote_desktop_release_control",
      "remote_desktop_pointer",
      "remote_desktop_scroll",
      "remote_desktop_type",
      "remote_desktop_key",
    ]);
  });

  it("refuses without a proven calling agent, or when the host cannot resolve one", async () => {
    const none = setup(async () => OWNER_AGENT, null);
    expect((await none.call("remote_desktop_list_screens")).structuredContent).toMatchObject({
      code: "ARD_CALLER_REFUSED",
    });
    const unresolved = setup(async () => null);
    expect(
      (await unresolved.call("remote_desktop_request_session", { screenId: "screen:1" })).isError,
    ).toBe(true);
    const mismatch = setup(async () => ({ ...OWNER_AGENT, agentId: "someone-else" }));
    expect((await mismatch.call("remote_desktop_list_screens")).structuredContent).toMatchObject({
      code: "ARD_CALLER_REFUSED",
    });
  });

  it("refuses Bots and non-Owner conversations through the service", async () => {
    const bot = setup(async () => ({ ...OWNER_AGENT, botManaged: true }));
    expect(
      (await bot.call("remote_desktop_request_session", { screenId: "screen:1" }))
        .structuredContent,
    ).toMatchObject({ code: "ARD_BOT_REFUSED" });
    const viewer = setup(async () => ({ ...OWNER_AGENT, ownerLevel: false }));
    expect((await viewer.call("remote_desktop_list_screens")).structuredContent).toMatchObject({
      code: "ARD_CALLER_REFUSED",
    });
  });

  it("request makes a pending session and a screenshot before approval is refused with no image", async () => {
    const t = setup();
    const asked = await t.call("remote_desktop_request_session", { screenId: "screen:1" });
    expect(asked.structuredContent).toMatchObject({ ok: true, state: "pending", sessionId: "s1" });
    const early = await t.call("remote_desktop_screenshot", { sessionId: "s1" });
    expect(early.isError).toBe(true);
    expect(early.structuredContent).toMatchObject({ code: "ARD_APPROVAL_PENDING" });
    expect(early.content.some((c) => c.type === "image")).toBe(false);
  });

  it("after the Owner approves, a screenshot returns an image with the untrusted-screen notice", async () => {
    const t = setup();
    await t.call("remote_desktop_request_session", { screenId: "screen:1" });
    expect(t.service.decide(owner, "s1", "approve").ok).toBe(true);
    const shot = await t.call("remote_desktop_screenshot", { sessionId: "s1" });
    expect(shot.isError).toBeUndefined();
    expect(shot.content[0]).toMatchObject({ type: "image", mimeType: "image/jpeg", data: "QUJD" });
    expect(shot.content[1]).toMatchObject({ type: "text", text: UNTRUSTED_SCREEN_NOTICE });
    expect(shot.structuredContent).toMatchObject({ ok: true, width: 800, height: 600 });
    expect(JSON.stringify(shot.structuredContent)).not.toContain("QUJD");
  });

  it("a second screenshot inside the rate window is refused with a delay", async () => {
    const t = setup();
    await t.call("remote_desktop_request_session", { screenId: "screen:1" });
    t.service.decide(owner, "s1", "approve");
    await t.call("remote_desktop_screenshot", { sessionId: "s1" });
    const again = await t.call("remote_desktop_screenshot", { sessionId: "s1" });
    expect(again.structuredContent).toMatchObject({ code: "ARD_RATE_LIMITED" });
    expect((again.structuredContent as { retryAfterMs: number }).retryAfterMs).toBeGreaterThan(0);
  });

  it("another agent cannot use this agent's session", async () => {
    const t = setup();
    await t.call("remote_desktop_request_session", { screenId: "screen:1" });
    t.service.decide(owner, "s1", "approve");
    const other = createAgentRemoteDesktopToolBindings({
      service: t.service,
      callerAgentId: "a2",
      resolveCaller: async () => ({ ...OWNER_AGENT, agentId: "a2" }),
    });
    const result = await other
      .find((b) => b.name === "remote_desktop_screenshot")!
      .handler({ sessionId: "s1" }, {});
    expect(result.structuredContent).toMatchObject({ code: "ARD_WRONG_AGENT" });
  });

  it("ending a session stops further screenshots", async () => {
    const t = setup();
    await t.call("remote_desktop_request_session", { screenId: "screen:1" });
    t.service.decide(owner, "s1", "approve");
    expect(
      (await t.call("remote_desktop_end_session", { sessionId: "s1" })).structuredContent,
    ).toEqual({ ok: true });
    t.advance(5_000);
    expect(
      (await t.call("remote_desktop_screenshot", { sessionId: "s1" })).structuredContent,
    ).toMatchObject({ code: "ARD_SESSION_ENDED" });
  });

  it("an aborted call returns a refusal without touching the service", async () => {
    const t = setup();
    const controller = new AbortController();
    controller.abort();
    const result = await t.bindings[1]!.handler(
      { screenId: "screen:1" },
      { signal: controller.signal },
    );
    expect(result.isError).toBe(true);
    expect(t.service.listActive()).toHaveLength(0);
  });

  describe("viewing another computer (serverId)", () => {
    /** Host A runs the tools; host B owns the screen. The route is the real wire handler against B's real service. */
    function twoHosts(
      options: { resolve?: (id: string) => Promise<AgentCaller | null>; reachable?: boolean } = {},
    ) {
      const b = setup();
      const a = new AgentRemoteDesktopService({
        nowMs: () => 1_000,
        newId: () => "unused",
        featureAvailable: () => true,
        planAllows: () => true,
        desktopAccessAllowed: () => true,
        listScreens: () => [],
        capture: async () => ({ status: "unavailable", reason: "failed" }),
        audit: () => undefined,
      });
      const uses: string[] = [];
      const tools = createAgentRemoteDesktopToolBindings({
        service: a,
        callerAgentId: "a1",
        resolveCaller: options.resolve ?? (async () => OWNER_AGENT),
        peers: {
          ownServerId: "srv-a",
          use: async (serverId, action) => {
            uses.push(serverId);
            if (options.reachable === false) throw new Error("unreachable");
            return action({
              agentDesktopAgentCall: async (p) =>
                (
                  await handleAgentDesktopRequest(b.service, owner, {
                    type: "stream.desktop.agent.request",
                    requestId: "x",
                    ...p,
                  })
                ).payload,
            });
          },
        },
      });
      const call = (name: string, input: unknown) =>
        tools.find((x) => x.name === name)!.handler(input, {});
      return { b, call, uses };
    }

    it("an agent on A requests, the person on B approves, and A gets the still", async () => {
      const t = twoHosts();
      expect(
        (await t.call("remote_desktop_list_screens", { serverId: "srv-b" })).structuredContent,
      ).toMatchObject({ ok: true, serverId: "srv-b", screens: [{ id: "screen:1" }] });
      const asked = await t.call("remote_desktop_request_session", {
        serverId: "srv-b",
        screenId: "screen:1",
      });
      const sessionId = (asked.structuredContent as { sessionId: string }).sessionId;
      expect(asked.structuredContent).toMatchObject({ ok: true, state: "pending" });
      expect(
        (await t.call("remote_desktop_screenshot", { serverId: "srv-b", sessionId }))
          .structuredContent,
      ).toMatchObject({ code: "ARD_APPROVAL_PENDING" });
      expect(t.b.service.decide(owner, sessionId, "approve").ok).toBe(true);
      const shot = await t.call("remote_desktop_screenshot", { serverId: "srv-b", sessionId });
      expect(shot.content[0]).toMatchObject({ type: "image", data: "QUJD" });
      expect(shot.content[1]).toMatchObject({ type: "text", text: UNTRUSTED_SCREEN_NOTICE });
      expect(
        (await t.call("remote_desktop_end_session", { serverId: "srv-b", sessionId }))
          .structuredContent,
      ).toMatchObject({ ok: true });
    });

    it("this host's own caller checks apply before anything is sent to another computer", async () => {
      const bot = twoHosts({ resolve: async () => ({ ...OWNER_AGENT, botManaged: true }) });
      expect(
        (
          await bot.call("remote_desktop_request_session", {
            serverId: "srv-b",
            screenId: "screen:1",
          })
        ).structuredContent,
      ).toMatchObject({ code: "ARD_BOT_REFUSED" });
      expect(bot.uses).toEqual([]);
      const viewer = twoHosts({ resolve: async () => ({ ...OWNER_AGENT, ownerLevel: false }) });
      expect(
        (await viewer.call("remote_desktop_list_screens", { serverId: "srv-b" })).isError,
      ).toBe(true);
      expect(viewer.uses).toEqual([]);
    });

    it("an unreachable or older computer is reported as not available, with no session", async () => {
      const t = twoHosts({ reachable: false });
      const result = await t.call("remote_desktop_request_session", {
        serverId: "srv-b",
        screenId: "screen:1",
      });
      expect(result.structuredContent).toMatchObject({ ok: false, code: "ARD_NOT_AVAILABLE" });
      expect(t.b.service.listActive()).toEqual([]);
    });

    it("naming this computer, or no computer, uses the local service and never a peer route", async () => {
      const t = twoHosts();
      await t.call("remote_desktop_list_screens", { serverId: "srv-a" });
      await t.call("remote_desktop_list_screens", {});
      await t.call("remote_desktop_list_screens", { serverId: "self" });
      expect(t.uses).toEqual([]);
    });

    it("without forwarding configured, naming another computer is refused", async () => {
      const t = setup();
      const result = await t.call("remote_desktop_list_screens", { serverId: "srv-b" });
      expect(result.structuredContent).toMatchObject({ ok: false, code: "ARD_NOT_AVAILABLE" });
    });
  });
});
