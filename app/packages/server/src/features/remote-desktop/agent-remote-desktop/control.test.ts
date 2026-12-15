import { describe, expect, it } from "vitest";
import type { StreamInputEvent } from "@getpaseo/protocol/remote-desktop";
import { AgentDesktopControl, type AgentControlScreen } from "./control.js";
import { agentChordDenied, agentKeyCode } from "./keys.js";
import { AgentRemoteDesktopService, type AgentCaller } from "./service.js";

const AGENT: AgentCaller = { agentId: "a1", ownerLevel: true, hostRun: true, botManaged: false };
const OWNER = { ownerLevel: true, deviceId: "d1" };

async function setup(options: { screen?: AgentControlScreen; enabled?: boolean } = {}) {
  const clock = { now: 1_000 };
  const state = { enabled: options.enabled ?? true, locked: false };
  const sent: { operation: string; events?: StreamInputEvent[] }[] = [];
  const audit: unknown[] = [];
  const screen: AgentControlScreen = options.screen ?? {
    id: "v1",
    width: 1000,
    height: 500,
  };
  let ids = 0;
  let onSleep: () => void | Promise<void> = () => undefined;
  const service = new AgentRemoteDesktopService({
    nowMs: () => clock.now,
    newId: () => `id-${++ids}`,
    featureAvailable: () => true,
    planAllows: () => true,
    desktopAccessAllowed: () => true,
    listScreens: () => [{ id: screen.id, name: "Screen" }],
    capture: async () => ({
      status: "ok",
      base64: "AAAA",
      width: 1000,
      height: 500,
      capturedAtMs: clock.now,
    }),
    audit: () => undefined,
  });
  const control = new AgentDesktopControl(service, {
    nowMs: () => clock.now,
    newId: () => `frame-${++ids}`,
    platform: "win32",
    enabled: () => state.enabled,
    inputAvailable: () => true,
    planAllows: () => true,
    listScreens: () => [screen],
    send: async (_sourceId, operation, events) => {
      sent.push({ operation, ...(events ? { events } : {}) });
      return state.locked && operation === "apply"
        ? { status: "refused", reason: "locked" }
        : { status: "ok" };
    },
    sleep: async () => {
      await onSleep();
    },
    audit: (entry) => audit.push(entry),
  });
  const requested = service.requestSession(AGENT, { screenId: screen.id });
  if (!requested.ok) throw new Error(requested.code);
  const sessionId = requested.sessionId;
  service.decide(OWNER, sessionId, "approve");
  const approve = async () => {
    control.watched();
    const out = control.request(AGENT, sessionId);
    if (!out.ok) return out;
    return control.decide(OWNER, sessionId, "approve");
  };
  const shot = async () => {
    clock.now += 1_100;
    control.watched();
    const out = await control.snapshot(AGENT, sessionId);
    return out.frameId ?? "none";
  };
  const click = (frameId: string) =>
    control.input(AGENT, sessionId, frameId, { kind: "pointer", action: "click", x: 10, y: 10 });
  const applied = () => sent.filter((entry) => entry.operation === "apply");
  return {
    clock,
    state,
    sent,
    audit,
    service,
    control,
    sessionId,
    approve,
    shot,
    click,
    applied,
    duringSleep: (run: () => void | Promise<void>) => {
      onSleep = run;
    },
  };
}

describe("agent desktop control", () => {
  it("needs the switch, a watcher and its own approval", async () => {
    const off = await setup({ enabled: false });
    expect(await off.approve()).toMatchObject({ code: "ARD_CONTROL_OFF" });

    // A physical screen is controlled the same way as a Virtual Screen.
    const physical = await setup({ screen: { id: "p1", width: 1000, height: 500 } });
    expect(await physical.approve()).toEqual({ ok: true });

    const t = await setup();
    expect(t.control.request(AGENT, t.sessionId)).toMatchObject({ code: "ARD_NO_WATCHER" });
    expect(await t.click(await t.shot())).toMatchObject({ code: "ARD_CONTROL_NOT_APPROVED" });
    t.control.request(AGENT, t.sessionId);
    expect(await t.click(await t.shot())).toMatchObject({ code: "ARD_CONTROL_PENDING" });
    expect(t.applied()).toHaveLength(0);
  });

  it("maps the seen picture to the screen and refuses any other frame", async () => {
    const t = await setup();
    await t.approve();
    const first = await t.shot();
    const second = await t.shot();
    expect(await t.click(first)).toMatchObject({ code: "ARD_FRAME_STALE" });
    expect(await t.click(second)).toEqual({ ok: true });
    expect(t.applied()[0]?.events?.[0]).toMatchObject({
      kind: "pointer",
      x: Math.round((10.5 / 1000) * 16_384),
      y: Math.round((10.5 / 500) * 16_384),
      space: "normalized",
    });
    t.clock.now += 31_000;
    t.control.watched();
    expect(await t.click(second)).toMatchObject({ code: "ARD_FRAME_STALE" });
  });

  it("types only after a click, and never a denied key", async () => {
    const t = await setup();
    await t.approve();
    const frame = await t.shot();
    const type = () => t.control.input(AGENT, t.sessionId, frame, { kind: "type", text: "hi" });
    expect(await type()).toMatchObject({ code: "ARD_CLICK_FIRST" });
    await t.click(frame);
    expect(await type()).toEqual({ ok: true });
    for (const input of [
      { kind: "key" as const, key: "l", modifiers: ["Meta" as const] },
      { kind: "key" as const, key: "Power" },
    ]) {
      expect(await t.control.input(AGENT, t.sessionId, frame, input)).toMatchObject({
        code: "ARD_KEY_REFUSED",
      });
    }
    expect(JSON.stringify(t.audit)).not.toContain('"hi"');
  });

  it("lets a person take over in the middle of a drag", async () => {
    const t = await setup();
    await t.approve();
    const frame = await t.shot();
    let sleeps = 0;
    t.duringSleep(async () => {
      if (++sleeps === 2) await t.control.setHolder(OWNER, t.sessionId, "human");
    });
    const drag = await t.control.input(AGENT, t.sessionId, frame, {
      kind: "pointer",
      action: "drag",
      x: 1,
      y: 1,
      toX: 90,
      toY: 90,
    });
    expect(drag).toMatchObject({ code: "ARD_HUMAN_HAS_CONTROL" });
    expect(t.applied()).toHaveLength(2);
    expect(t.sent.at(-1)?.operation).toBe("release");
    await t.control.setHolder(OWNER, t.sessionId, "agent");
    expect(await t.click(frame)).toMatchObject({ code: "ARD_FRAME_STALE" });
  });

  it.each([
    ["the switch goes off", (t: Awaited<ReturnType<typeof setup>>) => (t.state.enabled = false)],
    ["nobody is watching", (t: Awaited<ReturnType<typeof setup>>) => (t.clock.now += 16_000)],
    [
      "the agent is idle",
      (t: Awaited<ReturnType<typeof setup>>) => {
        t.clock.now += 120_000;
        t.control.watched();
      },
    ],
    [
      "viewing is stopped",
      (t: Awaited<ReturnType<typeof setup>>) => {
        t.service.endByOwner(OWNER, t.sessionId);
        t.control.viewEnded(t.sessionId);
      },
    ],
  ])("ends the grant when %s", async (_name, change) => {
    const t = await setup();
    await t.approve();
    change(t);
    t.control.sweep();
    expect(t.control.row(t.sessionId)).toBeUndefined();
    expect(t.sent.at(-1)?.operation).toBe("close");
  });

  it("reports a locked computer and releases what was held", async () => {
    const t = await setup();
    await t.approve();
    const frame = await t.shot();
    t.state.locked = true;
    expect(await t.click(frame)).toMatchObject({ code: "ARD_SURFACE_LOCKED" });
    expect(t.sent.at(-1)?.operation).toBe("release");
  });

  it("ends control and viewing on Stop at the computer", async () => {
    const t = await setup();
    await t.approve();
    t.control.stopFromComputer();
    expect(t.control.row(t.sessionId)).toBeUndefined();
    expect(t.service.listActive()).toHaveLength(0);
    expect(t.sent.at(-1)?.operation).toBe("close");
  });

  it("refuses keys outside the table and shutdown-like chords per OS", () => {
    expect(agentKeyCode("a")).toBe("KeyA");
    expect(agentKeyCode("Sleep")).toBeNull();
    expect(agentChordDenied("win32", "Delete", ["Control", "Alt", "Shift"])).toBe(true);
    expect(agentChordDenied("darwin", "KeyQ", ["Control", "Meta"])).toBe(true);
    expect(agentChordDenied("darwin", "KeyL", ["Meta"])).toBe(false);
  });
});
