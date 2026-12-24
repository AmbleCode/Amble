import { describe, expect, it, vi } from "vitest";
import { createKeyboardToolsController } from "../keyboard-tools/controller";
import type { KeyboardToolKeyEvent, KeyboardToolsAdmission } from "../keyboard-tools/types";
import { createOneSurfaceGesture, SLIDE_SLOP_PX } from "./gesture";
import { SURFACE_ROWS, surfaceKeyAt, type SurfaceControl } from "./layout";
import { createPointerAccelerator } from "./accelerate";

const touch = (dx = 0, dy = 0, numberActiveTouches = 1) => ({
  stateID: 0.5,
  dx,
  dy,
  numberActiveTouches,
});

function setup(options: { accelerator?: boolean } = {}) {
  let allowed = true;
  const tap = vi.fn();
  const contact = vi.fn();
  const pressed = vi.fn();
  const accelerator = createPointerAccelerator(() => 0);
  const gesture = createOneSurfaceGesture({
    allowed: () => allowed,
    tap,
    contact,
    pressed,
    accelerator: () => (options.accelerator ? accelerator : null),
  });
  return {
    gesture,
    tap,
    contact,
    pressed,
    deny: () => {
      allowed = false;
    },
  };
}

describe("one-surface gesture", () => {
  it("types on a tap and never moves the pointer", () => {
    const { gesture, tap, contact } = setup();
    gesture.begin(touch(), { x: 20, y: 30 });
    gesture.move(touch(3, 4));
    gesture.end(touch(3, 4, 0));
    expect(tap.mock.calls).toEqual([[{ x: 20, y: 30 }]]);
    expect(contact).not.toHaveBeenCalled();
  });

  it("moves the pointer on a slide with the trackpad's own contacts and never types", () => {
    const { gesture, tap, contact } = setup();
    gesture.begin(touch(), { x: 20, y: 30 });
    gesture.move(touch(SLIDE_SLOP_PX + 8, 0));
    gesture.move(touch(SLIDE_SLOP_PX + 30, 5));
    gesture.end(touch(SLIDE_SLOP_PX + 30, 5, 0));
    expect(contact.mock.calls).toEqual([
      ["begin", { pointerId: 1, clientX: 0, clientY: 0 }],
      ["move", { pointerId: 1, clientX: SLIDE_SLOP_PX + 8, clientY: 0 }],
      ["move", { pointerId: 1, clientX: SLIDE_SLOP_PX + 30, clientY: 5 }],
      ["end", { pointerId: 1, clientX: SLIDE_SLOP_PX + 30, clientY: 5 }],
    ]);
    expect(tap).not.toHaveBeenCalled();
  });

  it("stays a slide once it left the slop, even if the finger comes back", () => {
    const { gesture, tap, contact } = setup();
    gesture.begin(touch(), { x: 0, y: 0 });
    gesture.move(touch(40, 0));
    gesture.move(touch(0, 0));
    gesture.end(touch(0, 0, 0));
    expect(tap).not.toHaveBeenCalled();
    expect(contact.mock.calls.at(-1)?.[0]).toBe("end");
  });

  it("slop is above the pointer's own tap limit so a slide is never also a click", () => {
    expect(SLIDE_SLOP_PX).toBeGreaterThan(10);
  });

  it("a second finger cancels the touch: no key, no held pointer", () => {
    const { gesture, tap, contact } = setup();
    gesture.begin(touch(), { x: 1, y: 1 });
    gesture.move(touch(30, 0));
    gesture.move(touch(40, 0, 2));
    gesture.move(touch(60, 0, 1));
    gesture.end(touch(60, 0, 0));
    expect(tap).not.toHaveBeenCalled();
    expect(contact.mock.calls.map(([phase]) => phase)).toEqual(["begin", "move", "cancel"]);
  });

  it("sends nothing when input is not allowed, and cancels a slide that loses permission", () => {
    const denied = setup();
    denied.deny();
    denied.gesture.begin(touch(), { x: 1, y: 1 });
    denied.gesture.end(touch(0, 0, 0));
    expect(denied.tap).not.toHaveBeenCalled();
    expect(denied.contact).not.toHaveBeenCalled();

    const lost = setup();
    lost.gesture.begin(touch(), { x: 1, y: 1 });
    lost.gesture.move(touch(30, 0));
    lost.deny();
    lost.gesture.move(touch(60, 0));
    expect(lost.contact.mock.calls.map(([phase]) => phase)).toEqual(["begin", "move", "cancel"]);
  });

  it("highlights the pressed key only while a tap is possible", () => {
    const { gesture, pressed } = setup();
    gesture.begin(touch(), { x: 4, y: 5 });
    gesture.move(touch(30, 0));
    expect(pressed.mock.calls).toEqual([[{ x: 4, y: 5 }], [null]]);
  });

  it("shapes slide contacts only while acceleration is on", () => {
    const off = setup();
    off.gesture.begin(touch(), { x: 0, y: 0 });
    off.gesture.move(touch(20, 0));
    expect(off.contact.mock.calls[1]).toEqual(["move", { pointerId: 1, clientX: 20, clientY: 0 }]);
    const on = setup({ accelerator: true });
    on.gesture.begin(touch(), { x: 0, y: 0 });
    on.gesture.move(touch(20, 0));
    // The fixed clock makes the elapsed time one millisecond: 20 px/ms is capped at 3x.
    expect(on.contact.mock.calls[1]?.[1].clientX).toBeGreaterThan(20);
  });
});

describe("one-surface typing through the keyboard controller", () => {
  const admission: KeyboardToolsAdmission = {
    generation: "g",
    connected: true,
    controlAllowed: true,
    ready: true,
  };

  function typing() {
    const sent: KeyboardToolKeyEvent[] = [];
    const controller = createKeyboardToolsController({
      generation: "g",
      getAdmission: () => admission,
      getSender: () => (event) => {
        sent.push(event as KeyboardToolKeyEvent);
      },
      isActive: () => true,
    });
    const size = { width: 400, height: SURFACE_ROWS.length * 40 };
    const activate = (control: SurfaceControl) => {
      if (control.type === "key") controller.press(control.key);
      if (control.type === "modifier") controller.toggleModifier(control.modifier);
    };
    const pointer = vi.fn();
    const gesture = createOneSurfaceGesture({
      allowed: () => true,
      tap: (point) => {
        const key = surfaceKeyAt(SURFACE_ROWS, size, point);
        if (key) activate(key.control);
      },
      contact: pointer,
    });
    return { sent, gesture, pointer };
  }

  it("a tap on q sends one key down and one key up, and no pointer event", () => {
    const { sent, gesture, pointer } = typing();
    gesture.begin(touch(), { x: 5, y: 2.5 * 40 });
    gesture.end(touch(0, 0, 0));
    expect(sent).toEqual([
      { kind: "key", key: "q", code: "KeyQ", down: true },
      { kind: "key", key: "q", code: "KeyQ", down: false },
    ]);
    expect(pointer).not.toHaveBeenCalled();
  });

  it("a slide across keys sends no key at all", () => {
    const { sent, gesture, pointer } = typing();
    gesture.begin(touch(), { x: 5, y: 2.5 * 40 });
    gesture.move(touch(60, 0));
    gesture.move(touch(120, 0));
    gesture.end(touch(120, 0, 0));
    expect(sent).toEqual([]);
    expect(pointer).toHaveBeenCalled();
  });

  it("a sticky Shift applies to the next tapped key only", () => {
    const { sent, gesture } = typing();
    gesture.begin(touch(), { x: 5, y: 4.5 * 40 });
    gesture.end(touch(0, 0, 0));
    gesture.begin(touch(), { x: 5, y: 2.5 * 40 });
    gesture.end(touch(0, 0, 0));
    gesture.begin(touch(), { x: 5, y: 2.5 * 40 });
    gesture.end(touch(0, 0, 0));
    expect(sent.map((event) => `${event.key}${event.down ? "+" : "-"}`)).toEqual([
      "Shift+",
      "q+",
      "q-",
      "Shift-",
      "q+",
      "q-",
    ]);
  });
});
