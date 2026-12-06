import pino from "pino";
import { describe, expect, it, vi } from "vitest";
import type { AppAccessEvent } from "./access-requests.js";
import { ComputerControlState } from "./control.js";
import { ComputerUseError } from "./errors.js";
import type { OcuTransport } from "./ocu-transport.js";
import { ComputerUseService } from "./service.js";
import { ComputerControlSession } from "./session.js";
import type { ComputerUseSettings } from "./settings.js";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function createHarness(
  options: { startup?: Promise<void>; hasPromptSurface?: () => boolean } = {},
) {
  const settings: ComputerUseSettings = { enabled: true, appAllowlist: ["TextEdit"] };
  let time = 1_000_000;
  const calls: string[] = [];
  const events: AppAccessEvent[] = [];
  let closed = 0;
  let held: ReturnType<typeof deferred<unknown>> | null = null;
  const service = new ComputerUseService({
    readSettings: () => settings,
    saveSettings: (next) => Object.assign(settings, next),
    emitAccessEvent: (_agentId, event) => events.push(event),
    ...(options.hasPromptSurface ? { hasPromptSurface: options.hasPromptSurface } : {}),
    logger: pino({ level: "silent" }),
    platform: "linux",
    now: () => time,
    resolveSupport: () => ({ supported: true }),
    resolveLaunch: () => ({ command: "ocu", args: ["mcp"] }),
    createTransport: async (): Promise<OcuTransport> => {
      await options.startup;
      return {
        async listToolNames() {
          return [];
        },
        async callTool(name) {
          calls.push(name);
          if (held) return held.promise;
          return { content: [{ type: "text", text: `${name} ok` }] };
        },
        async close() {
          closed += 1;
          held?.reject(new Error("helper closed"));
          held = null;
        },
      };
    },
  });
  return {
    service,
    calls,
    events,
    click: (agentId = "agent-1") => service.call(agentId, "desktop_click", { app: "TextEdit" }),
    closed: () => closed,
    hold() {
      held = deferred<unknown>();
    },
    advance(ms: number) {
      time += ms;
    },
    answer(allow: boolean, owner = true) {
      const request = events.findLast((event) => event.type === "requested");
      if (!request) throw new Error("nothing was asked");
      return service.accessRequests.respond({
        agentId: request.agentId,
        requestId: request.requestId,
        allow,
        owner,
      });
    },
  };
}

async function codeOf(run: Promise<unknown>): Promise<string> {
  try {
    await run;
  } catch (error) {
    if (error instanceof ComputerUseError) return error.code;
    throw error;
  }
  throw new Error("expected a refusal");
}

describe("the host grant", () => {
  it("stops an action authorized just before a Stop landed", () => {
    const state = new ComputerControlState(() => 0);
    const other = state.begin("other-agent", "TextEdit");
    const authorizedAt = state.stopLevel("agent-1");
    expect(state.stop("other-agent")).toEqual(["other-agent"]);
    const action = state.begin("agent-1", "TextEdit", authorizedAt);
    expect(action.stopped()).toBe(true);
    action.end();
    other.end();
  });
});

describe("computer control", () => {
  it("counts an agent as controlling for a minute after it acted", async () => {
    const harness = createHarness();
    expect(harness.service.controlling("agent-1")).toBeNull();
    await harness.click();
    expect(harness.service.controlling("agent-1")).toBe("TextEdit");
    expect(harness.service.controlling("agent-2")).toBeNull();
    harness.advance(59_999);
    expect(harness.service.controlling("agent-1")).toBe("TextEdit");
    harness.advance(1);
    expect(harness.service.controlling("agent-1")).toBeNull();
  });

  it("does not count listing applications as control", async () => {
    const harness = createHarness();
    await harness.service.call("agent-1", "desktop_list_apps", {});
    expect(harness.service.controlling("agent-1")).toBeNull();
    await expect(harness.service.stopControl("agent-1")).resolves.toBe(false);
  });

  it("keeps counting an action that is still running", async () => {
    const harness = createHarness();
    harness.hold();
    const running = harness.click();
    await vi.waitFor(() => expect(harness.calls).toHaveLength(1));
    harness.advance(10 * 60_000);
    expect(harness.service.controlling("agent-1")).toBe("TextEdit");
    await harness.service.stopControl("agent-1");
    await expect(codeOf(running)).resolves.toBe("COMPUTER_USE_STOPPED");
  });

  it("answers an action in flight stopped and ends its helper session", async () => {
    const harness = createHarness();
    harness.hold();
    const running = harness.click();
    await vi.waitFor(() => expect(harness.calls).toHaveLength(1));
    await expect(harness.service.stopControl("agent-1")).resolves.toBe(true);
    await expect(codeOf(running)).resolves.toBe("COMPUTER_USE_STOPPED");
    expect(harness.closed()).toBe(1);
    expect(harness.service.controlling("agent-1")).toBeNull();
  });

  it("never reaches the desktop when Stop lands while the helper is starting", async () => {
    const startup = deferred<void>();
    const harness = createHarness({ startup: startup.promise });
    const running = harness.click();
    await vi.waitFor(() => expect(harness.service.controlling("agent-1")).toBe("TextEdit"));
    await harness.service.stopControl("agent-1");
    startup.resolve();
    await expect(codeOf(running)).resolves.toBe("COMPUTER_USE_STOPPED");
    expect(harness.calls).toEqual([]);
    expect(harness.closed()).toBe(1);
  });

  it("asks the person again before the next action and continues only on an Owner Allow", async () => {
    const harness = createHarness();
    await harness.click();
    await harness.service.stopControl("agent-1");
    const next = harness.click();
    await vi.waitFor(() => expect(harness.events).toHaveLength(1));
    expect(harness.events[0]).toMatchObject({ type: "requested", app: "TextEdit", resume: true });
    expect(harness.calls).toEqual(["click"]);
    expect(harness.answer(true, false)).toBe(false);
    expect(harness.answer(true)).toBe(true);
    await expect(next).resolves.toMatchObject({ content: [{ text: "click ok" }] });
    await harness.click();
    expect(harness.events.filter((event) => event.type === "requested")).toHaveLength(1);
  });

  it("stays stopped when the person says no", async () => {
    const harness = createHarness();
    await harness.click();
    await harness.service.stopControl("agent-1");
    const next = harness.click();
    await vi.waitFor(() => expect(harness.events).toHaveLength(1));
    harness.answer(false);
    await expect(codeOf(next)).resolves.toBe("COMPUTER_USE_STOPPED");
    expect(harness.calls).toEqual(["click"]);
  });

  it("withdraws a waiting ask when Stop is pressed again", async () => {
    const harness = createHarness();
    await harness.click();
    await harness.service.stopControl("agent-1");
    const next = harness.click();
    await vi.waitFor(() => expect(harness.events).toHaveLength(1));
    await harness.service.stopControl("agent-1");
    await expect(codeOf(next)).resolves.toBe("COMPUTER_USE_STOPPED");
    expect(harness.events.at(-1)).toMatchObject({ type: "resolved", state: "denied" });
  });

  it("revokes the host grant for a detached agent and a caller on another computer", async () => {
    const harness = createHarness({ hasPromptSurface: () => false });
    await harness.click("agent-1");
    await harness.service.stopControl("agent-1");
    await expect(codeOf(harness.click("detached-agent"))).resolves.toBe("COMPUTER_USE_STOPPED");
    await expect(codeOf(harness.click("remote-caller"))).resolves.toBe("COMPUTER_USE_STOPPED");
    expect(harness.calls).toEqual(["click"]);
  });

  it("does not leave another agent acting after Stop, and lets the Owner allow one app again", async () => {
    const harness = createHarness();
    await harness.click("agent-1");
    await harness.click("agent-2");
    await harness.service.stopControl("agent-1");
    expect(harness.closed()).toBe(2);
    const next = harness.click("agent-2");
    await vi.waitFor(() => expect(harness.events).toHaveLength(1));
    expect(harness.events[0]).toMatchObject({ type: "requested", agentId: "agent-2" });
    expect(harness.answer(true)).toBe(true);
    await expect(next).resolves.toMatchObject({ content: [{ text: "click ok" }] });
  });
});

describe("computer.control requests", () => {
  function session(allowed: { read: boolean; write: boolean }) {
    const sent: unknown[] = [];
    const stopControl = vi.fn(async () => true);
    const subject = new ComputerControlSession({
      service: { controlling: () => "TextEdit", stopControl },
      canRead: () => allowed.read,
      canWrite: () => allowed.write,
      agentExists: (agentId) => agentId === "agent-1",
      emitForSource: (message) => sent.push(message),
    });
    return { subject, sent, stopControl };
  }

  it("refuses without authority and never calls the service", async () => {
    const { subject, sent, stopControl } = session({ read: false, write: false });
    await subject.dispatch({
      type: "computer.control.get.request",
      requestId: "1",
      agentId: "agent-1",
    });
    await subject.dispatch({
      type: "computer.control.stop.request",
      requestId: "2",
      agentId: "agent-1",
    });
    expect(sent).toMatchObject([
      { payload: { app: null, error: "COMPUTER_CONTROL_DENIED" } },
      { payload: { stopped: false, error: "COMPUTER_CONTROL_DENIED" } },
    ]);
    expect(stopControl).not.toHaveBeenCalled();
  });

  it("reports and stops a known agent only", async () => {
    const { subject, sent, stopControl } = session({ read: true, write: true });
    await subject.dispatch({
      type: "computer.control.get.request",
      requestId: "1",
      agentId: "agent-1",
    });
    await subject.dispatch({
      type: "computer.control.stop.request",
      requestId: "2",
      agentId: "other",
    });
    await subject.dispatch({
      type: "computer.control.stop.request",
      requestId: "3",
      agentId: "agent-1",
    });
    expect(sent).toMatchObject([
      { payload: { app: "TextEdit", error: null } },
      { payload: { stopped: false, error: "COMPUTER_CONTROL_UNAVAILABLE" } },
      { payload: { stopped: true, error: null } },
    ]);
    expect(stopControl).toHaveBeenCalledTimes(1);
  });
});
