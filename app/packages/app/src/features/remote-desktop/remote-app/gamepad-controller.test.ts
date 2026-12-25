import { describe, expect, test } from "vitest";
import {
  GAMEPAD_BUTTON,
  parseGamepadViewerMessage,
} from "@getpaseo/protocol/desktop-gamepad-channel";
import { createGamepadController, gamepadToState, type GamepadLike } from "./gamepad-controller";

function pad(overrides: Partial<GamepadLike> & { pressed?: number[] } = {}): GamepadLike {
  const { pressed = [], ...rest } = overrides;
  return {
    index: 0,
    connected: true,
    mapping: "standard",
    buttons: Array.from({ length: 17 }, (_, at) => ({
      pressed: pressed.includes(at),
      value: pressed.includes(at) ? 1 : 0,
    })),
    axes: [0, 0, 0, 0],
    ...rest,
  };
}

describe("gamepadToState", () => {
  test("maps the standard layout to the Xbox 360 report, raw and without deadzone", () => {
    const state = gamepadToState(
      pad({
        pressed: [0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 13, 14, 15, 16],
        axes: [1, 1, -1, -0.001],
      }),
    );
    expect(state).toEqual({
      buttons:
        GAMEPAD_BUTTON.a |
        GAMEPAD_BUTTON.b |
        GAMEPAD_BUTTON.x |
        GAMEPAD_BUTTON.y |
        GAMEPAD_BUTTON.leftShoulder |
        GAMEPAD_BUTTON.rightShoulder |
        GAMEPAD_BUTTON.back |
        GAMEPAD_BUTTON.start |
        GAMEPAD_BUTTON.leftStick |
        GAMEPAD_BUTTON.rightStick |
        GAMEPAD_BUTTON.dpadUp |
        GAMEPAD_BUTTON.dpadDown |
        GAMEPAD_BUTTON.dpadLeft |
        GAMEPAD_BUTTON.dpadRight |
        GAMEPAD_BUTTON.guide,
      lt: 0,
      rt: 0,
      lx: 32767,
      ly: -32767,
      rx: -32767,
      ry: 33,
    });
  });

  test("triggers are analog and clamped; hostile values become zero", () => {
    const buttons = pad().buttons.map((button, at) =>
      at === 6 ? { pressed: true, value: 0.5 } : at === 7 ? { pressed: true, value: 7 } : button,
    );
    expect(gamepadToState(pad({ buttons }))).toMatchObject({ lt: 128, rt: 255 });
    expect(gamepadToState(pad({ axes: [Number.NaN, Infinity, -Infinity, 2] }))).toMatchObject({
      lx: 0,
      ly: 0,
      rx: 0,
      ry: -32768,
    });
  });

  test("non-standard or short pads are not translated", () => {
    expect(gamepadToState(pad({ mapping: "" }))).toBeNull();
    expect(gamepadToState(pad({ buttons: [] }))).toBeNull();
    expect(gamepadToState(pad({ axes: [0] }))).toBeNull();
  });
});

describe("gamepad controller", () => {
  function rig() {
    const sent: unknown[] = [];
    const pads: Array<GamepadLike | null> = [];
    const flags = { enabled: true, admitted: true, open: true };
    let poll: (() => void) | undefined;
    const intervals: Array<() => void> = [];
    const controller = createGamepadController({
      send: (text) => {
        if (!flags.open) return false;
        sent.push(parseGamepadViewerMessage(text));
        return true;
      },
      getGamepads: () => pads,
      enabled: () => flags.enabled,
      admitted: () => flags.admitted,
      setInterval: (run) => {
        intervals.push(run);
        poll = run;
        return intervals.length;
      },
      clearInterval: () => {},
      nowMs: () => 0,
    });
    return { controller, sent, pads, flags, poll: () => poll!(), intervals };
  }

  test("only probes until the host answers; the toggle is not consulted for the probe", () => {
    const r = rig();
    r.flags.enabled = false;
    r.controller.start();
    expect(r.sent).toEqual([{ type: "gamepad-probe" }]);
    r.pads[0] = pad();
    r.poll();
    expect(r.sent).toHaveLength(1);
    expect(r.controller.supported()).toBe(false);
  });

  test("support is announced once, then pads connect on the next poll", () => {
    const r = rig();
    const seen: boolean[] = [];
    r.controller.onSupportChange((value) => seen.push(value));
    r.controller.start();
    r.controller.handleHost({ type: "gamepad-support", available: true, slots: 4 });
    r.controller.handleHost({ type: "gamepad-support", available: true, slots: 4 });
    expect(seen).toEqual([true]);
    r.pads[0] = pad({ index: 2 });
    r.poll();
    expect(r.sent.slice(1)).toEqual([
      { type: "gamepad-connect", slot: 0 },
      { type: "gamepad-state", slot: 0, state: expect.objectContaining({ buttons: 0 }) },
    ]);
  });

  test("an unchanged state is not resent until the repeat interval", () => {
    const r = rig();
    r.controller.start();
    r.controller.handleHost({ type: "gamepad-support", available: true, slots: 4 });
    r.pads[0] = pad();
    r.poll();
    const count = r.sent.length;
    r.poll();
    r.poll();
    expect(r.sent).toHaveLength(count);
  });

  test("turning the toggle off or losing focus disconnects every pad", () => {
    const r = rig();
    r.controller.start();
    r.controller.handleHost({ type: "gamepad-support", available: true, slots: 4 });
    r.pads[0] = pad();
    r.pads[1] = pad({ index: 1 });
    r.poll();
    r.flags.enabled = false;
    r.controller.refresh();
    expect(
      r.sent.filter((m) => (m as { type: string }).type === "gamepad-disconnect"),
    ).toHaveLength(2);
    r.flags.enabled = true;
    r.flags.admitted = false;
    r.poll();
    expect(r.sent.filter((m) => (m as { type: string }).type === "gamepad-connect")).toHaveLength(
      2,
    );
  });

  test("a closed channel never marks a pad connected", () => {
    const r = rig();
    r.controller.start();
    r.controller.handleHost({ type: "gamepad-support", available: true, slots: 4 });
    r.flags.open = false;
    r.pads[0] = pad();
    r.poll();
    r.flags.open = true;
    r.poll();
    expect(r.sent.some((m) => (m as { type: string }).type === "gamepad-connect")).toBe(true);
  });

  test("a host release backs the pad off instead of reconnecting in a loop", () => {
    let now = 0;
    const sent: string[] = [];
    const pads = [pad()];
    let run: () => void = () => {};
    const controller = createGamepadController({
      send: (text) => {
        sent.push(text);
        return true;
      },
      getGamepads: () => pads,
      enabled: () => true,
      admitted: () => true,
      nowMs: () => now,
      setInterval: (fn) => {
        run = fn;
        return 1;
      },
      clearInterval: () => {},
    });
    controller.start();
    controller.handleHost({ type: "gamepad-support", available: true, slots: 4 });
    run();
    controller.handleHost({ type: "gamepad-released", slot: 0 });
    const before = sent.length;
    run();
    expect(sent).toHaveLength(before);
    now = 2_500;
    run();
    expect(sent.length).toBeGreaterThan(before);
  });

  test("stop disconnects pads and ignores later host messages", () => {
    const r = rig();
    r.controller.start();
    r.controller.handleHost({ type: "gamepad-support", available: true, slots: 4 });
    r.pads[0] = pad();
    r.poll();
    r.controller.stop();
    expect(r.sent.at(-1)).toEqual({ type: "gamepad-disconnect", slot: 0 });
    const count = r.sent.length;
    r.controller.handleHost({ type: "gamepad-released", slot: 0 });
    r.poll();
    expect(r.sent).toHaveLength(count);
  });

  test("probing stops after a few unanswered attempts", () => {
    const r = rig();
    r.controller.start();
    for (let index = 0; index < 20; index += 1) r.intervals[0]?.();
    expect(r.sent.filter((m) => (m as { type: string }).type === "gamepad-probe")).toHaveLength(5);
  });
});
