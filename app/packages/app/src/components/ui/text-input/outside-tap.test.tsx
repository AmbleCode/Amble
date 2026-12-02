// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import type { GestureResponderEvent } from "react-native";
import { useKeyboardDismissOnOutsideTap } from "./outside-tap.native";

const mocks = vi.hoisted(() => ({
  focused: {} as object | null,
  visible: true,
  inputTarget: null as object | null,
  blur: vi.fn(),
  dismiss: vi.fn(async () => {}),
}));
vi.mock("react-native", () => ({
  TextInput: {
    State: {
      currentlyFocusedInput: () => mocks.focused,
      isTextInput: (target: unknown) => target === mocks.inputTarget,
      blurTextInput: mocks.blur,
    },
  },
}));
vi.mock("react-native-keyboard-controller", () => ({
  KeyboardController: {
    isVisible: () => mocks.visible,
    dismiss: mocks.dismiss,
  },
}));

const container = document.createElement("div");
let root: ReturnType<typeof createRoot>;
let handlers: ReturnType<typeof useKeyboardDismissOnOutsideTap>;
function Surface({ enabled }: { enabled: boolean }) {
  handlers = useKeyboardDismissOnOutsideTap(enabled);
  return null;
}
function mount(enabled = true) {
  mocks.focused = {};
  mocks.visible = true;
  mocks.inputTarget = null;
  root = createRoot(container);
  act(() => root.render(<Surface enabled={enabled} />));
}
function touch(target: object, { x = 0, y = 0, time = 0, count = 1 } = {}): GestureResponderEvent {
  return {
    target,
    nativeEvent: {
      pageX: x,
      pageY: y,
      timestamp: time,
      touches: Array(count).fill({}),
      changedTouches: [],
    },
  } as unknown as GestureResponderEvent;
}
afterEach(() => {
  act(() => root.unmount());
  vi.clearAllMocks();
});

test("outside taps dismiss the keyboard without claiming the button's responder", () => {
  mount();
  const input = mocks.focused,
    button = {};
  expect(handlers.onStartShouldSetResponderCapture(touch(button))).toBe(false);
  handlers.onTouchEnd(touch(button, { time: 80, count: 0 }));
  expect(mocks.dismiss).toHaveBeenCalledOnce();
  expect(mocks.blur).toHaveBeenCalledWith(input);
});
test.each([
  "input",
  "scroll",
  "long-press",
  "cancel",
  "new-field",
  "other-input",
  "hardware",
  "multi-touch",
  "disabled",
])("%s interaction keeps its focus and gesture behavior", (kind) => {
  mount(kind !== "disabled");
  if (kind === "hardware") mocks.visible = false;
  const target = kind === "input" ? mocks.focused! : {};
  if (kind === "other-input") mocks.inputTarget = target;
  handlers.onStartShouldSetResponderCapture(touch(target));
  if (kind === "scroll") handlers.onTouchMove(touch(target, { y: 30 }));
  if (kind === "multi-touch") handlers.onTouchMove(touch(target, { count: 2 }));
  if (kind === "cancel") handlers.onTouchCancel();
  if (kind === "new-field") mocks.focused = {};
  handlers.onTouchEnd(touch(target, { time: kind === "long-press" ? 500 : 80, count: 0 }));
  expect(mocks.dismiss).not.toHaveBeenCalled();
  expect(mocks.blur).not.toHaveBeenCalled();
});
