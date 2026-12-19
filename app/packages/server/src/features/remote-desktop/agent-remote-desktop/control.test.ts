import { describe, expect, it } from "vitest";
import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import type { NativeAgentInputResult } from "@getpaseo/protocol/whole-desktop";
import {
  AgentRemoteDesktopService,
  createAgentRemoteDesktopToolBindings,
  handleAgentDesktopRequest,
  toInputEvents,
  type AgentCaller,
  type AgentRemoteDesktopAudit,
  type DecidingPrincipal,
} from "./index.js";

const agent: AgentCaller = {
  agentId: "agent-1",
  ownerLevel: true,
  hostRun: true,
  botManaged: false,
};
const owner: DecidingPrincipal = { ownerLevel: true, deviceId: "phone-1" };
const screenshot = { width: 101, height: 51 };

function setup(
  options: { control?: boolean; available?: boolean; result?: NativeAgentInputResult } = {},
) {
  const state = { control: options.control ?? true, ids: 0, now: 1_000_000 };
  const audit: AgentRemoteDesktopAudit[] = [];
  const sent: StreamInputEvent[][] = [];
  const service = new AgentRemoteDesktopService({
    nowMs: () => state.now,
    newId: () => `s${++state.ids}`,
    featureAvailable: () => true,
    planAllows: () => true,
    desktopAccessAllowed: () => true,
    listScreens: () => [{ id: "screen:0", name: "Main" }],
    capture: async () => ({
      status: "image",
      format: "jpeg",
      base64: "AAAA",
      ...screenshot,
      capturedAtMs: 1,
    }),
    controlEnabled: () => state.control,
    controlAvailable: () => options.available ?? true,
    sendInput: async (_screenId, events) => {
      sent.push(events);
      return options.result ?? { status: "applied" };
    },
    audit: (entry) => audit.push(entry),
  });
  const request = () => {
    const out = service.requestSession(agent, { screenId: "screen:0" });
    if (!out.ok) throw new Error(out.code);
    return out;
  };
  return { service, state, audit, sent, request };
}

describe("agent remote desktop control: the switch", () => {
  it("starts a controlling session at once when the switch is on", () => {
    const { service, request } = setup();
    expect(request()).toMatchObject({ state: "active", control: true });
    expect(service.listActive()).toMatchObject([{ state: "active", control: true }]);
  });

  it("stays view only and waits for a person when the switch is off", async () => {
    const { service, request, sent } = setup({ control: false });
    const out = request();
    expect(out.state).toBe("pending");
    service.decide(owner, out.sessionId, "approve");
    expect(await service.input(agent, out.sessionId, { action: "key", key: "enter" })).toEqual({
      ok: false,
      code: "ARD_CONTROL_OFF",
    });
    expect(sent).toEqual([]);
  });

  it("stays view only when this computer cannot apply input", () => {
    const { request } = setup({ available: false });
    expect(request()).toMatchObject({ state: "pending" });
  });

  it("upgrades a waiting request once the switch is turned on", () => {
    const { state, request } = setup({ control: false });
    const first = request();
    state.control = true;
    expect(request()).toMatchObject({
      sessionId: first.sessionId,
      state: "active",
      control: true,
    });
  });

  it("ends a controlling session when the switch is turned off", async () => {
    const { service, state, sent, request } = setup();
    const { sessionId } = request();
    state.control = false;
    expect(await service.input(agent, sessionId, { action: "key", key: "enter" })).toEqual({
      ok: false,
      code: "ARD_SESSION_REVOKED",
    });
    expect(service.listActive()).toEqual([]);
    expect(sent).toEqual([]);
  });

  it("asks a person again after they pressed Stop", () => {
    const { service, request } = setup();
    service.endByOwner(owner, request().sessionId);
    const again = request();
    expect(again.state).toBe("pending");
    expect(service.listActive()).toMatchObject([{ state: "pending", control: true }]);
    service.decide(owner, again.sessionId, "approve");
    service.endByAgent(agent, again.sessionId);
    expect(request().state).toBe("active");
  });
});

describe("agent remote desktop control: input", () => {
  it("needs a screenshot before a pointer action, then maps its pixels to the screen", async () => {
    const { service, sent, request, audit } = setup();
    const { sessionId } = request();
    const click = { action: "click", x: 100, y: 25 } as const;
    expect(await service.input(agent, sessionId, click)).toEqual({
      ok: false,
      code: "ARD_SCREENSHOT_FIRST",
    });
    await service.snapshot(agent, sessionId);
    expect(await service.input(agent, sessionId, click)).toEqual({ ok: true });
    const at = { kind: "pointer", x: 16384, y: 8192, space: "normalized" };
    expect(sent).toEqual([
      [at, { ...at, button: "left", down: true }, { ...at, button: "left", down: false }],
    ]);
    expect(audit.at(-1)).toMatchObject({ event: "input", kind: "click", outcome: "applied" });
  });

  it("never records what was typed", async () => {
    const { service, request, audit } = setup();
    await service.input(agent, request().sessionId, { action: "type", text: "hunter2" });
    expect(JSON.stringify(audit)).not.toContain("hunter2");
  });

  it("refuses another agent's session", async () => {
    const { service, sent, request } = setup();
    const { sessionId } = request();
    const other = { ...agent, agentId: "agent-2" };
    expect(await service.input(other, sessionId, { action: "key", key: "a" })).toEqual({
      ok: false,
      code: "ARD_WRONG_AGENT",
    });
    expect(sent).toEqual([]);
  });

  it("reports why the engine refused", async () => {
    const { service, request } = setup({ result: { status: "unavailable", reason: "locked" } });
    expect(await service.input(agent, request().sessionId, { action: "key", key: "a" })).toEqual({
      ok: false,
      code: "ARD_INPUT_UNAVAILABLE",
      reason: "locked",
    });
  });

  it("is reachable from the tools and from a paired computer", async () => {
    const { service, sent } = setup();
    const tools = createAgentRemoteDesktopToolBindings({
      service,
      callerAgentId: agent.agentId,
      resolveCaller: async () => agent,
    });
    const run = async (name: string, input: unknown) =>
      (await tools.find((tool) => tool.name === name)!.handler(input, {})).structuredContent;
    const session = (await run("remote_desktop_request_session", { screenId: "screen:0" })) as {
      sessionId: string;
      control: boolean;
    };
    expect(session.control).toBe(true);
    expect(
      await run("remote_desktop_key", { sessionId: session.sessionId, key: "ctrl+c" }),
    ).toEqual({
      ok: true,
    });

    const base = {
      type: "stream.desktop.agent.request",
      requestId: "r1",
      agentId: "agent-9",
      peerServerId: "host-a",
    } as const;
    const requested = await handleAgentDesktopRequest(service, owner, {
      ...base,
      action: "agent-request",
      screenId: "screen:0",
    });
    expect(requested.payload.result).toMatchObject({ session: { state: "active", control: true } });
    const typed = await handleAgentDesktopRequest(service, owner, {
      ...base,
      action: "agent-input",
      sessionId: (requested.payload.result as { session: { sessionId: string } }).session.sessionId,
      input: { action: "type", text: "hi" },
    });
    expect(typed.payload.result).toEqual({ ok: true });
    expect(sent).toHaveLength(2);
  });
});

describe("agent actions as host input events", () => {
  const events = (action: Parameters<typeof toInputEvents>[0]) => {
    const out = toInputEvents(action, screenshot);
    return out.ok ? out.events : out.reason;
  };
  const keys = (chord: string) => {
    const out = events({ action: "key", key: chord });
    return typeof out === "string"
      ? out
      : out.map((event) => (event.kind === "key" ? `${event.key}${event.down ? "+" : "-"}` : "?"));
  };

  it("presses modifiers around a key and releases them in reverse", () => {
    expect(keys("ctrl+shift+T")).toEqual(["Control+", "Shift+", "t+", "t-", "Shift-", "Control-"]);
    expect(keys("win")).toEqual(["Meta+", "Meta-"]);
    expect(keys("+")).toEqual(["++", "+-"]);
    expect(keys("ctrl++")).toEqual(["Control+", "++", "+-", "Control-"]);
    expect(keys("hyper+a")).toBe("invalid");
    expect(keys("nosuchkey")).toBe("invalid");
    expect(keys("constructor")).toBe("invalid");
  });

  it("splits long text without cutting a surrogate pair, and sends tabs as keys", () => {
    const text = "a".repeat(255) + "\u{1F600}\tb\r\nc";
    const out = events({ action: "type", text });
    expect(out).toEqual([
      { kind: "text", text: "a".repeat(255) },
      { kind: "text", text: "\u{1F600}" },
      { kind: "key", key: "Tab", code: "Tab", down: true },
      { kind: "key", key: "Tab", code: "Tab", down: false },
      { kind: "text", text: "b\nc" },
    ]);
    expect(events({ action: "type", text: "\u0007" })).toBe("invalid");
  });

  it("refuses a point outside the screenshot", () => {
    expect(events({ action: "click", x: 101, y: 0 })).toBe("invalid");
    expect(events({ action: "drag", x: 0, y: 0, toX: 0, toY: 51 })).toBe("invalid");
  });

  it("drags with the button held and scrolls in the wire's direction", () => {
    const drag = events({ action: "drag", x: 0, y: 0, toX: 100, toY: 50 });
    expect(drag).toHaveLength(13);
    expect((drag as StreamInputEvent[]).at(-1)).toEqual({
      kind: "pointer",
      x: 16384,
      y: 16384,
      space: "normalized",
      button: "left",
      down: false,
    });
    const scroll = events({ action: "scroll", x: 0, y: 0, direction: "down", amount: 6 });
    expect((scroll as StreamInputEvent[]).slice(1)).toEqual([
      { kind: "scroll", dx: 0, dy: -4 },
      { kind: "scroll", dx: 0, dy: -2 },
    ]);
  });
});
