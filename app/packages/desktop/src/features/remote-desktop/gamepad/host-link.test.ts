import { describe, expect, test, vi } from "vitest";
import {
  encodeGamepadMessage,
  NEUTRAL_GAMEPAD_STATE,
  parseGamepadHostMessage,
  type GamepadState,
  type GamepadViewerMessage,
} from "@getpaseo/protocol/desktop-gamepad-channel";
import { FakeGamepadInjector } from "./fake-injector.js";
import { createGamepadHostLink } from "./host-link.js";

const pressed: GamepadState = { ...NEUTRAL_GAMEPAD_STATE, buttons: 0x1000 };

function rig(options: { available?: boolean; authorized?: () => boolean; rumble?: boolean } = {}) {
  let clock = 100;
  const injector = new FakeGamepadInjector();
  const createInjector = vi.fn(() => injector);
  const sent: string[] = [];
  const timers: Array<() => void> = [];
  const link = createGamepadHostLink({
    available: () => Promise.resolve(options.available !== false),
    createInjector,
    authorized: options.authorized ?? (() => true),
    ...(options.rumble ? { rumble: true } : {}),
    nowMs: () => clock,
    setTimer: (run) => timers.push(run),
    clearTimer: () => {},
  });
  const say = (sessionId: string, message: GamepadViewerMessage) =>
    link.message(sessionId, message, (text) => sent.push(`${sessionId}:${text}`));
  return { link, injector, createInjector, sent, say, timers, tick: (ms: number) => (clock += ms) };
}

describe("gamepad host link", () => {
  test("answers a probe only when the driver is available and the session may control", async () => {
    const ok = rig({ rumble: true });
    ok.say("a", { type: "gamepad-probe" });
    await Promise.resolve();
    await Promise.resolve();
    expect(parseGamepadHostMessage(ok.sent[0]!.slice(2))).toEqual({
      type: "gamepad-support",
      available: true,
      slots: 4,
      rumble: true,
    });
    const absent = rig({ available: false });
    absent.say("a", { type: "gamepad-probe" });
    await Promise.resolve();
    await Promise.resolve();
    expect(absent.sent).toEqual([]);
    const denied = rig({ authorized: () => false });
    denied.say("a", { type: "gamepad-probe" });
    await Promise.resolve();
    await Promise.resolve();
    expect(denied.sent).toEqual([]);
  });

  test("a probe that throws is silence, not an error", async () => {
    const link = createGamepadHostLink({
      available: () => Promise.reject(new Error("driver")),
      createInjector: () => null,
      authorized: () => true,
    });
    link.message("a", { type: "gamepad-probe" }, () => {
      throw new Error("no send");
    });
    await Promise.resolve();
    await Promise.resolve();
  });

  test("no injector exists until a control session connects a pad", () => {
    const r = rig();
    r.say("a", { type: "gamepad-probe" });
    expect(r.createInjector).not.toHaveBeenCalled();
    r.say("a", { type: "gamepad-state", slot: 0, state: pressed });
    expect(r.createInjector).not.toHaveBeenCalled();
    const denied = rig({ authorized: () => false });
    denied.say("a", { type: "gamepad-connect", slot: 0 });
    expect(denied.createInjector).not.toHaveBeenCalled();
  });

  test("a refused plug tells the viewer and leaves nothing open", () => {
    const r = rig();
    r.injector.refusePlug = true;
    r.say("a", { type: "gamepad-connect", slot: 0 });
    expect(r.sent).toEqual([`a:${encodeGamepadMessage({ type: "gamepad-released", slot: 0 })}`]);
    expect(r.injector.closed).toBe(true);
    const none = createGamepadHostLink({
      available: () => Promise.resolve(true),
      createInjector: () => null,
      authorized: () => true,
    });
    const out: string[] = [];
    none.message("a", { type: "gamepad-connect", slot: 0 }, (text) => out.push(text));
    expect(out).toHaveLength(1);
  });

  test("pads are capped at four across sessions, and slots are per session", () => {
    const r = rig();
    for (const id of ["a", "b"])
      for (const slot of [0, 1, 2]) r.say(id, { type: "gamepad-connect", slot });
    expect(r.injector.pads.size).toBe(4);
    expect(r.sent.filter((line) => line.includes("gamepad-released"))).toHaveLength(2);
    r.say("a", { type: "gamepad-connect", slot: 0 });
    expect(r.injector.pads.size).toBe(4);
  });

  test("end and close unplug every pad of the session, neutral first", () => {
    const r = rig();
    r.say("a", { type: "gamepad-connect", slot: 0 });
    r.say("b", { type: "gamepad-connect", slot: 0 });
    r.tick(10);
    r.say("a", { type: "gamepad-state", slot: 0, state: pressed });
    expect(r.injector.pads.get(0)?.buttons).toBe(0x1000);
    r.link.end("a");
    expect(r.injector.pads.has(0)).toBe(false);
    expect(r.injector.log).toContain("update 0 0");
    expect(r.injector.closed).toBe(false);
    r.link.close();
    expect(r.injector.pads.size).toBe(0);
    expect(r.injector.closed).toBe(true);
    r.say("c", { type: "gamepad-connect", slot: 0 });
    expect(r.injector.pads.size).toBe(0);
  });

  test("a state for a pad the host dropped is answered once a second, never applied", () => {
    const r = rig();
    r.say("a", { type: "gamepad-state", slot: 2, state: pressed });
    r.say("a", { type: "gamepad-state", slot: 2, state: pressed });
    expect(r.sent).toHaveLength(1);
    r.tick(1_001);
    r.say("a", { type: "gamepad-state", slot: 2, state: pressed });
    expect(r.sent).toHaveLength(2);
    expect(r.injector.updates()).toBe(0);
  });

  test("a deferred state is re-authorized when it would apply", () => {
    let allowed = true;
    const r = rig({ authorized: () => allowed });
    r.say("a", { type: "gamepad-connect", slot: 0 });
    r.tick(10);
    r.say("a", { type: "gamepad-state", slot: 0, state: pressed });
    r.say("a", { type: "gamepad-state", slot: 0, state: { ...pressed, buttons: 0x2000 } });
    expect(r.timers).toHaveLength(1);
    allowed = false;
    r.timers[0]!();
    expect(r.injector.pads.get(0)?.buttons).toBe(0);
    expect(r.injector.log).not.toContain("update 0 8192");
  });

  test("rumble reaches only pads whose viewer can vibrate, and repeats are dropped", () => {
    const r = rig({ rumble: true });
    r.say("a", { type: "gamepad-connect", slot: 1, rumble: true });
    r.say("b", { type: "gamepad-connect", slot: 0 });
    r.injector.gameRumbles(0, 200, 10);
    r.injector.gameRumbles(0, 200, 10);
    r.injector.gameRumbles(1, 200, 10);
    r.injector.gameRumbles(3, 1, 1);
    expect(r.sent).toEqual([
      `a:${encodeGamepadMessage({ type: "gamepad-rumble", slot: 1, low: 200, high: 10 })}`,
    ]);
  });

  test("a driver that throws never breaks the session", () => {
    const r = rig();
    r.say("a", { type: "gamepad-connect", slot: 0 });
    r.injector.update = () => {
      throw new Error("driver");
    };
    r.tick(10);
    expect(() => r.say("a", { type: "gamepad-state", slot: 0, state: pressed })).not.toThrow();
    expect(() => r.link.end("a")).not.toThrow();
  });
});
