import { expect, test, vi } from "vitest";
import { createTrackpadGesture } from "./trackpad-gesture";

const state = (dx = 0, dy = 0, numberActiveTouches = 1) => ({
  stateID: 0.125,
  dx,
  dy,
  numberActiveTouches,
});
function setup() {
  let allowed = true;
  const contact = vi.fn(),
    scroll = vi.fn();
  const gesture = createTrackpadGesture({ allowed: () => allowed, contact, scroll });
  return {
    gesture,
    contact,
    scroll,
    deny: () => {
      allowed = false;
    },
  };
}

test("native fractional gesture identity becomes one integer input contact for movement and completion", () => {
  const { gesture, contact, scroll } = setup();
  gesture.begin(state());
  gesture.move(state(32, 16));
  gesture.end(state(32, 16, 0));
  expect(contact.mock.calls).toEqual([
    ["begin", { pointerId: 1, clientX: 0, clientY: 0 }],
    ["move", { pointerId: 1, clientX: 32, clientY: 16 }],
    ["end", { pointerId: 1, clientX: 32, clientY: 16 }],
  ]);
  expect(scroll).not.toHaveBeenCalled();
});

test("two fingers cancel the tap/drag and scroll; one remaining finger cannot click or move", () => {
  const { gesture, contact, scroll } = setup();
  gesture.begin(state());
  gesture.move(state(12, 48, 2));
  gesture.move(state(24, 72, 2));
  gesture.move(state(64, 144, 1));
  gesture.end(state(64, 144, 0));
  expect(contact.mock.calls.map(([phase]) => phase)).toEqual(["begin", "cancel"]);
  expect(scroll.mock.calls).toEqual([
    [0, -2],
    [-1, -1],
  ]);
  gesture.begin(state());
  gesture.end(state(0, 0, 0));
  expect(contact.mock.calls.at(-1)?.[0]).toBe("end");
});

test("denial, interruption and a replaced gesture never deliver stale moves or clicks", () => {
  const { gesture, contact, scroll, deny } = setup();
  gesture.begin(state());
  gesture.move({ ...state(10), stateID: 8 });
  deny();
  gesture.move(state(20));
  gesture.end(state(20, 0, 0));
  gesture.begin(state());
  expect(contact.mock.calls.map(([phase]) => phase)).toEqual(["begin", "cancel"]);
  expect(scroll).not.toHaveBeenCalled();
});

test("large scroll gestures remain bounded and cancellation does not synthesize a tap", () => {
  const { gesture, contact, scroll } = setup();
  gesture.begin(state());
  gesture.move(state(1e6, -1e6, 2));
  gesture.cancel();
  gesture.end(state(1e6, -1e6, 0));
  expect(scroll).toHaveBeenCalledExactlyOnceWith(-4, 4);
  expect(contact.mock.calls.map(([phase]) => phase)).toEqual(["begin", "cancel"]);
});
