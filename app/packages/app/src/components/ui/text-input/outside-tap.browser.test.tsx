import React, { act, useCallback } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { Pressable, Text, View } from "react-native";
import { useKeyboardDismissOnOutsideTap } from "./outside-tap.native";

vi.mock("react-native", async (original) => {
  const actual = await original<typeof import("react-native")>();
  return {
    ...actual,
    TextInput: {
      State: {
        currentlyFocusedInput: () =>
          document.activeElement instanceof HTMLTextAreaElement ? document.activeElement : null,
        blurTextInput: (input: HTMLTextAreaElement) => input.blur(),
      },
    },
  };
});
vi.mock("react-native-keyboard-controller", () => ({
  KeyboardController: {
    isVisible: () => document.activeElement instanceof HTMLTextAreaElement,
    dismiss: async () => {},
  },
}));

function Surface({ onPress }: { onPress(): void }) {
  const handlers = useKeyboardDismissOnOutsideTap(true);
  const press = useCallback(() => onPress(), [onPress]);
  return (
    <View {...handlers}>
      <textarea aria-label="Message" defaultValue="Keep my unsent draft" />
      <View testID="history">
        <Text>Conversation history</Text>
      </View>
      <Pressable accessibilityRole="button" onPress={press}>
        <Text>Open tools</Text>
      </Pressable>
    </View>
  );
}

function touch(element: Element, type: "touchstart" | "touchmove" | "touchend", y = 10) {
  const point = new Touch({
    identifier: 1,
    target: element,
    clientX: 10,
    clientY: y,
    pageX: 10,
    pageY: y,
  });
  element.dispatchEvent(
    new TouchEvent(type, {
      bubbles: true,
      cancelable: true,
      touches: type === "touchend" ? [] : [point],
      targetTouches: type === "touchend" ? [] : [point],
      changedTouches: [point],
    }),
  );
}

test("outside taps reach the native touch observer without consuming buttons or clearing the draft", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  const press = vi.fn();
  try {
    await act(async () => root.render(<Surface onPress={press} />));
    const input = container.querySelector("textarea")!;
    const history = container.querySelector('[data-testid="history"]')!;
    const button = container.querySelector('[role="button"]')!;
    input.focus();
    await act(async () => {
      touch(input, "touchstart");
      touch(input, "touchend");
    });
    expect(document.activeElement).toBe(input);
    await act(async () => {
      touch(history, "touchstart");
      touch(history, "touchmove", 50);
      touch(history, "touchend", 50);
    });
    expect(document.activeElement).toBe(input);
    await act(async () => {
      touch(history, "touchstart");
      touch(history, "touchend");
    });
    expect(document.activeElement).not.toBe(input);
    expect(input.value).toBe("Keep my unsent draft");
    input.focus();
    await act(async () => {
      touch(button, "touchstart");
      touch(button, "touchend");
      // Programmatic TouchEvents do not synthesize the browser's compatibility click.
      button.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
    });
    expect(press).toHaveBeenCalledOnce();
    expect(document.activeElement).not.toBe(input);
  } finally {
    await act(async () => root.unmount());
    container.remove();
    vi.unstubAllGlobals();
  }
});
